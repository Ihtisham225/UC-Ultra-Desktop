/**
 * Leave arithmetic. Pure — no Prisma, no React.
 *
 * ⚠️ Days are counted as plain calendar days, in strings, never by subtracting
 * two instants. A span crossing a daylight-saving change is 23 or 25 hours
 * long, and dividing by 24 silently loses or gains a day.
 */

export const LEAVE_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const LEAVE_STATUS_LABEL: Record<LeaveStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

const dayNumber = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
};

/**
 * How many days a leave covers, both ends included.
 *
 * A half day is only meaningful on a single date — half of a fortnight is not
 * a thing anyone means — so the flag is ignored on a span.
 */
export function countLeaveDays(start: string, end: string, isHalfDay = false): number {
  const days = dayNumber(end) - dayNumber(start) + 1;
  if (days <= 0) return 0;
  if (isHalfDay && start === end) return 0.5;
  return days;
}

/** Every date a leave covers, as plain days — for marking up a register. */
export function leaveDays(start: string, end: string): string[] {
  const out: string[] = [];
  const [y, m, d] = start.split("-").map(Number);
  const last = dayNumber(end);
  for (let i = 0; ; i += 1) {
    const at = new Date(Date.UTC(y, m - 1, d + i));
    const iso = at.toISOString().slice(0, 10);
    if (dayNumber(iso) > last) break;
    out.push(iso);
    if (i > 400) break; // a span longer than a year is a typo, not leave
  }
  return out;
}

export interface LeaveTypeDto {
  id: string;
  name: string;
  annual_quota: number;
  is_paid: boolean;
  sort_order: number;
  is_archived: boolean;
}

export interface LeaveDto {
  id: string;
  employee_id: string;
  employee_name: string;
  leave_type_id: string | null;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string | null;
  status: string;
  is_half_day: boolean;
  review_notes: string | null;
  reviewed_at: string | null;
}

export interface LeaveBalanceRow {
  employee_id: string;
  name: string;
  /** Per leave type: what was taken this year against the quota. */
  taken: { leave_type: string; days: number; quota: number; is_paid: boolean }[];
  pending: number;
}

type Done = { ok: true } | { ok: false; error: string };

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface LeavesApi {
  listTypes: (includeArchived?: boolean) => Promise<LeaveTypeDto[]>;
  saveType: (input: {
    id?: string | null;
    name: string;
    annual_quota: number;
    is_paid: boolean;
    sort_order?: number;
  }) => Promise<{ ok: true; id: string } | { ok: false; error: string }>;
  setTypeArchived: (id: string, archived: boolean) => Promise<Done>;
  removeType: (id: string) => Promise<Done>;
  /** Seeding cannot fail — it adds the defaults the shop is missing. */
  seedTypes: () => Promise<{ ok: true; added: number }>;
  list: (filters?: {
    from?: string | null;
    to?: string | null;
    status?: string | null;
    employee_id?: string | null;
  }) => Promise<LeaveDto[]>;
  mine: () => Promise<LeaveDto[]>;
  save: (input: {
    id?: string | null;
    employee_id?: string | null;
    leave_type_id?: string | null;
    start_date: string;
    end_date: string;
    is_half_day?: boolean;
    reason?: string | null;
  }) => Promise<{ ok: true; id: string; total_days: number } | { ok: false; error: string }>;
  review: (id: string, status: LeaveStatus, notes?: string | null) => Promise<Done>;
  remove: (id: string) => Promise<Done>;
  balances: (year?: number) => Promise<LeaveBalanceRow[]>;
  staff: () => Promise<{ id: string; name: string }[]>;
}
