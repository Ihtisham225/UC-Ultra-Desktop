/**
 * Salesmen's commission — the one place it is worked out.
 *
 * A salesman is an ordinary employee on the payroll; each bill they are
 * credited with keeps the terms of the day it was made (sales.commission_type
 * / commission_rate), so a new rate never re-prices old bills.
 *
 *   percent → the bill after discount, without tax, less refunds × rate ÷ 100
 *   fixed   → the rate, for as long as anything of the bill is left
 *
 * It is earned the day the bill is made, paid or not. A refund takes its share
 * back on the day of the refund.
 *
 * ⚠️ What a payslip carries is everything earned UP TO its period's end less
 * what the employee's other payslips carry — not "this month's bills". So a
 * bill edited, deleted, returned, or synced late from a till after its month
 * was paid corrects itself on the next payslip, and nothing is paid twice.
 *
 * Pure (no Prisma, no React). ⚠️ COPIED verbatim to the desktop, pinned by its
 * `src/test/commission.test.ts`.
 */

export type CommissionType = "percent" | "fixed";

type Num = number | string | null | undefined;
const n = (v: Num) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

export interface CommissionTerms {
  commission_type: CommissionType | null;
  commission_rate: number;
}

/** Anything typed or stored, as terms. No type, or nothing to pay = none. */
export function commissionTerms(type: unknown, rate: Num): CommissionTerms {
  const t = type === "percent" || type === "fixed" ? type : null;
  const r = r2(Math.max(0, n(rate)));
  return t && r > 0 ? { commission_type: t, commission_rate: t === "percent" ? Math.min(100, r) : r } : { commission_type: null, commission_rate: 0 };
}

/** What these terms earn on a bill worth `base`. */
export function commissionOn(base: number, t: { commission_type: string | null; commission_rate: Num }): number {
  return t.commission_type === "percent" ? r2((base * n(t.commission_rate)) / 100)
    : t.commission_type === "fixed" && base > 0 ? r2(n(t.commission_rate))
    : 0;
}

/** "2% of each bill" / "Rs 50 per bill" / "" when there is none. */
export function commissionLabel(t: { commission_type: string | null; commission_rate: Num }, money: (v: number) => string): string {
  if (t.commission_type === "percent") return `${r2(n(t.commission_rate))}% of each bill`;
  if (t.commission_type === "fixed") return `${money(n(t.commission_rate))} per bill`;
  return "";
}

export interface CommissionBill {
  id: string;
  receipt_number: string | null;
  customer_name: string | null;
  /** ISO instant. */
  created_at: string;
  total: Num;
  tax: Num;
  commission_type: string | null;
  commission_rate: Num;
  returns: { created_at: string; total_refund: Num }[];
}

/** What one bill stood at by an instant: its value, and the commission on it. */
export function billCommissionAt(b: CommissionBill, before: number): { base: number; commission: number } {
  if (new Date(b.created_at).getTime() >= before) return { base: 0, commission: 0 };
  const refunded = b.returns.reduce((s, r) => (new Date(r.created_at).getTime() < before ? s + n(r.total_refund) : s), 0);
  const base = r2(Math.max(0, n(b.total) - n(b.tax) - refunded));
  return { base, commission: commissionOn(base, b) };
}

/** The instant a day (yyyy-MM-dd) starts for someone `tz` minutes behind UTC (Date.getTimezoneOffset). */
export function dayStart(day: string, tz: number, addDays = 0): number {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d + addDays) + tz * 60_000;
}

export interface CommissionSlip {
  id: string;
  /** yyyy-MM-dd, both inclusive. */
  period_start: string;
  period_end: string;
  /** A draft is worked out again; anything else is settled as it stands. */
  draft: boolean;
  commission: number;
}

export interface SlipCommission {
  commission: number;
  /** This period's own bills: their value, and how many. */
  sales: number;
  bills: number;
  /** The part of `commission` that puts earlier periods right (may be negative). */
  carry: number;
}

/** One bill on a payslip's list. A refund on an earlier bill shows as a minus. */
export interface CommissionLine {
  sale_id: string;
  receipt_number: string | null;
  customer_name: string | null;
  created_at: string;
  base: number;
  commission: number;
  /** The bill is from an earlier period; this is a refund taken in this one. */
  returned: boolean;
}

/** The bills behind one period, newest first. */
export function commissionLines(bills: CommissionBill[], start: string, end: string, tz = 0): CommissionLine[] {
  const from = dayStart(start, tz), to = dayStart(end, tz, 1);
  return bills
    .map((b) => {
      const was = billCommissionAt(b, from), now = billCommissionAt(b, to);
      const at = new Date(b.created_at).getTime();
      return {
        sale_id: b.id, receipt_number: b.receipt_number, customer_name: b.customer_name, created_at: b.created_at,
        base: r2(now.base - was.base), commission: r2(now.commission - was.commission),
        returned: at < from, mine: at >= from && at < to,
      };
    })
    .filter((l) => l.mine || l.base !== 0 || l.commission !== 0)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(({ mine: _mine, ...l }) => l);
}

/**
 * The commission on every DRAFT payslip of one employee. Drafts are taken
 * oldest first; each gets what has been earned by its end (or by the end of a
 * later payslip that is already settled, which covered that stretch) less what
 * the settled payslips and the earlier drafts carry. Never below zero: what
 * is still to be taken back waits for the next payslip.
 */
export function commissionForDrafts(slips: CommissionSlip[], bills: CommissionBill[], tz = 0): Map<string, SlipCommission> {
  const earnedBy = (day: string) => {
    const before = dayStart(day, tz, 1);
    return bills.reduce((s, b) => s + billCommissionAt(b, before).commission, 0);
  };
  const settled = slips.filter((s) => !s.draft);
  let carried = settled.reduce((s, x) => s + x.commission, 0);
  const settledTo = settled.reduce((m, s) => (s.period_end > m ? s.period_end : m), "");
  const out = new Map<string, SlipCommission>();
  for (const s of slips.filter((x) => x.draft).sort((a, b) => a.period_end.localeCompare(b.period_end))) {
    const commission = r2(Math.max(0, earnedBy(s.period_end > settledTo ? s.period_end : settledTo) - carried));
    carried += commission;
    const lines = commissionLines(bills, s.period_start, s.period_end, tz);
    const own = r2(lines.reduce((t, l) => t + l.commission, 0));
    out.set(s.id, {
      commission,
      sales: r2(lines.reduce((t, l) => t + l.base, 0)),
      bills: lines.filter((l) => !l.returned).length,
      carry: r2(commission - own),
    });
  }
  return out;
}
