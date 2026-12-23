import type { BillProfit } from "@/lib/bill-profit";

/**
 * One bill's profit: the amount, its share of the bill, and a warning when some
 * item on it was never bought through the app (its cost counts as nothing, so
 * the figure reads too high).
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
export function BillProfitText({ value, formatMoney, label }: {
  value: BillProfit | null | undefined;
  formatMoney: (n: number) => string;
  /** Word before the amount, where no column heading says it. */
  label?: string;
}) {
  if (!value) return null;
  return (
    <div className="text-xs tabular-nums">
      <span className={`font-medium ${value.profit < 0 ? "text-destructive" : "text-success"}`}>
        {label ? `${label} ` : ""}{formatMoney(value.profit)}
      </span>
      {value.percent !== null && <span className="text-muted-foreground"> ({value.percent}%)</span>}
      {value.uncosted > 0 && (
        <div className="text-[11px] text-warning" title="Bought outside the app, so its cost is not known and the profit reads too high.">
          {value.uncosted} item{value.uncosted === 1 ? "" : "s"} with no cost
        </div>
      )}
    </div>
  );
}
