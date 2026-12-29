/**
 * What a hospital's Analytics page is handed, and how its days become a chart.
 *
 * Pure — COPIED verbatim to the desktop, pinned there by
 * src/test/hospital-analytics.test.ts.
 */
import { chartBucket, localDay, parseDay } from "./analytics-window";

/** One day with something on it. Days with nothing are not sent. */
export interface HospitalDay {
  /** yyyy-MM-dd */
  day: string;
  /** Procedure fees on the day's cases, plus the till's sales. */
  earned: number;
  /** Of that, what was left once the cases' and the till's own costs came out. Null = not yours to see. */
  kept: number | null;
  /** Expenses and salaries paid. Null = not yours to see. */
  spent: number | null;
  patients: number;
  discharges: number;
}

export interface TopRow {
  id: string;
  name: string;
  quantity: number;
  /** A procedure's fees, or a consumable's cost. Null = not yours to see. */
  amount: number | null;
}

/**
 * ⚠️ Null always means "this role may not see it" (Profit & cost, or Expenses),
 * never zero: draw nothing for it.
 */
export interface HospitalAnalytics {
  cases: number;
  new_patients: number;
  /** Procedure fees on the discharged cases. */
  procedures_earned: number;
  /** Null when the hospital has no till and never had. */
  till: { sales: number; bills: number; profit: number | null } | null;
  /** What came out of the cases, and what was left. */
  case_costs: { consumables: number; tests: number; charges: number; net: number } | null;
  overheads: { expenses: number; salaries: number; depreciation: number; asset_gain: number } | null;
  /** The same figure as Reports → Statement. */
  net_profit: number | null;
  /** Goods used or sold with no cost behind them, so the profit reads high. */
  uncosted_lines: number;
  daily: HospitalDay[];
  top_procedures: TopRow[];
  top_consumables: TopRow[];
  expenses_by_category: { name: string; total: number }[] | null;
  stock: {
    value: number | null;
    near_expiry: number;
    expired: number;
    expired_value: number | null;
    /** How many days ahead "near" looks (Settings). */
    expiry_days: number;
  };
}

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface HospitalAnalyticsApi {
  load: (from: string, to: string, fromISO: string, toISO: string) => Promise<HospitalAnalytics>;
  /** The oldest record, for the "All" range. */
  firstDay: () => Promise<string | null>;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Every day (or, on a long range, every month) from `from` to `to`, empty ones included. */
export function hospitalSeries(daily: HospitalDay[], from: string, to: string): (HospitalDay & { label: string })[] {
  const monthly = chartBucket(from, to) === "month";
  const out: (HospitalDay & { label: string })[] = [];
  const at = new Map<string, HospitalDay>();
  // A figure this role can't see stays null on every point.
  const kept = daily.some((d) => d.kept !== null) ? 0 : null;
  const spent = daily.some((d) => d.spent !== null) ? 0 : null;
  const end = parseDay(to);
  const start = parseDay(from);
  for (
    let d = monthly ? new Date(start.getFullYear(), start.getMonth(), 1) : start;
    d <= end;
    d = monthly ? new Date(d.getFullYear(), d.getMonth() + 1, 1) : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  ) {
    const day = localDay(d);
    const row = {
      day, earned: 0, kept, spent, patients: 0, discharges: 0,
      label: monthly ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : `${MONTHS[d.getMonth()]} ${d.getDate()}`,
    };
    out.push(row);
    at.set(monthly ? day.slice(0, 7) : day, row);
  }
  for (const d of daily) {
    const row = at.get(monthly ? d.day.slice(0, 7) : d.day);
    if (!row) continue;
    row.earned += d.earned;
    row.patients += d.patients;
    row.discharges += d.discharges;
    if (d.kept !== null) row.kept = (row.kept ?? 0) + d.kept;
    if (d.spent !== null) row.spent = (row.spent ?? 0) + d.spent;
  }
  const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
  return out.map((r) => ({ ...r, earned: r2(r.earned), kept: r.kept === null ? null : r2(r.kept), spent: r.spent === null ? null : r2(r.spent) }));
}
