/**
 * What the attendance register says a pay period owes.
 *
 * `computePayslip` already takes `unpaidDays` and divides the basic wage by the
 * days in the period. This is where that figure comes from when a shop keeps a
 * register — worked out here, pure, so the same answer is available on a
 * terminal and on the web.
 *
 * ⚠️⚠️ **A day nobody marked is NOT an absence.** Only a day explicitly marked
 * absent, or covered by approved unpaid leave, is counted. A shop that forgets
 * to take the register for a week would otherwise dock every wage in it, which
 * is the opposite of what the register is for. The screen says how many days
 * were marked at all, so a manager can see when the answer rests on thin
 * evidence.
 *
 * ⚠️ The figure is a SUGGESTION. `payslips.unpaid_days` is an editable field
 * that a manager may already have adjusted, and overwriting that from the
 * register would quietly undo their decision. Offer it; never apply it.
 */

export interface AttendanceDayFact {
  /** "yyyy-MM-dd". */
  day: string;
  /** "present" | "absent" | "leave", as recorded. */
  status: string;
}

export interface LeaveFact {
  start_date: string;
  end_date: string;
  total_days: number;
  status: string;
  /** False for unpaid leave — the whole reason this matters. */
  is_paid: boolean;
}

export interface UnpaidSummary {
  /** The figure to offer for `payslips.unpaid_days`. */
  unpaid_days: number;
  /** Days marked absent with no approved leave behind them. */
  absent_days: number;
  /** Days of approved leave on an unpaid type. */
  unpaid_leave_days: number;
  /** Days of approved leave that is paid — recorded, but costs nothing. */
  paid_leave_days: number;
  /** How many days of the period were marked at all. */
  days_recorded: number;
  late_days: number;
}

const dayNumber = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
};

/** Days of a leave that fall inside the window, both ends included. */
export function leaveDaysInWindow(leave: LeaveFact, from: string, to: string): number {
  const start = Math.max(dayNumber(leave.start_date), dayNumber(from));
  const end = Math.min(dayNumber(leave.end_date), dayNumber(to));
  if (end < start) return 0;
  const inside = end - start + 1;
  const whole = dayNumber(leave.end_date) - dayNumber(leave.start_date) + 1;
  // A half day is recorded as 0.5 over a single date; clipping a longer leave
  // to the window keeps its own per-day rate rather than assuming one day each.
  if (whole <= 0) return 0;
  return (leave.total_days / whole) * inside;
}

export function summariseUnpaid(args: {
  from: string;
  to: string;
  attendance: (AttendanceDayFact & { is_late?: boolean })[];
  leaves: LeaveFact[];
}): UnpaidSummary {
  const { from, to } = args;
  const inWindow = args.attendance.filter((a) => a.day >= from && a.day <= to);
  const approved = args.leaves.filter((l) => l.status === "approved");

  // Which dates approved leave covers, so an absence already explained by leave
  // is not charged twice.
  const covered = new Set<string>();
  for (const l of approved) {
    const start = Math.max(dayNumber(l.start_date), dayNumber(from));
    const end = Math.min(dayNumber(l.end_date), dayNumber(to));
    for (let n = start; n <= end; n += 1) {
      covered.add(new Date(n * 86_400_000).toISOString().slice(0, 10));
    }
  }

  const absent = inWindow.filter((a) => a.status === "absent" && !covered.has(a.day)).length;
  let unpaidLeave = 0;
  let paidLeave = 0;
  for (const l of approved) {
    const days = leaveDaysInWindow(l, from, to);
    if (l.is_paid) paidLeave += days;
    else unpaidLeave += days;
  }

  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    unpaid_days: r2(absent + unpaidLeave),
    absent_days: absent,
    unpaid_leave_days: r2(unpaidLeave),
    paid_leave_days: r2(paidLeave),
    days_recorded: inWindow.length,
    late_days: inWindow.filter((a) => a.is_late).length,
  };
}
