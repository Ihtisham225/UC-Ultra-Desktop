/**
 * The hospital's entry-by-entry reports, the ones UHMS had: every discharge in
 * full, every procedure done, purchases, expenses, patients, salary slips,
 * attendance, leaves and rosters.
 *
 * Shapes, the figures above each list, and nothing else: no Prisma, no React.
 * ⚠️ COPIED verbatim to the desktop (pinned by its `hospital-records.test.ts`).
 *
 * UHMS's tenth report, Tickets, has no counterpart: the module was never
 * brought over (docs/hospital-migration.md, "Phase 11").
 */

export interface DischargeRecord {
  id: string;
  number: string | null;
  /** The plain day of the case. */
  date: string;
  mr_no: string | null;
  cath_id: string | null;
  patient: string;
  procedures: string;
  /** Lines added on top; what a procedure brought with it is not counted. */
  items: number;
  tests: number;
  fee: number;
  included_goods: number;
  added_goods: number;
  tests_cost: number;
  doctor: number;
  hospital: number;
  staff: number;
  other: number;
  staff_names: string;
  /** What the hospital kept: the fee less every cost. Negative is a loss. */
  net: number;
  payment: string;
  notes: string | null;
}

export interface ProcedureRecord {
  id: string;
  date: string;
  number: string | null;
  mr_no: string | null;
  patient: string;
  procedure: string;
  fee: number;
}

export interface PurchaseRecord {
  id: string;
  /** An instant; shown as the reader's day. */
  date: string;
  supplier: string;
  invoice: string | null;
  product: string;
  batch: string | null;
  quantity: number;
  /** Null when the line isn't tracked as a batch. */
  remaining: number | null;
  unit_cost: number;
  /** The line's share of expenses and tax. */
  extra: number;
  /** Goods plus `extra`: what the line really cost. */
  total: number;
  selling_price: number | null;
  expiry: string | null;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  description: string;
  category: string;
  paid_to: string | null;
  method: string;
  amount: number;
  /** False for a category the owner keeps out of profit. */
  in_profit: boolean;
}

export interface PatientRecord {
  id: string;
  /** An instant. */
  registered: string;
  mr_no: string | null;
  cath_id: string | null;
  name: string;
  gender: string | null;
  age: string | null;
  guardian: string | null;
  phone: string | null;
  doctor: string | null;
}

export interface SalaryRecord {
  id: string;
  employee: string;
  period_start: string;
  period_end: string;
  basic: number;
  /** Allowances, bonus and commission. */
  additions: number;
  /** Unpaid days and other deductions, without the advance. */
  deductions: number;
  advance: number;
  net: number;
  status: "draft" | "finalized" | "paid";
  paid_on: string | null;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  employee: string;
  status: string;
  shift: string | null;
  /** Instants. */
  check_in: string | null;
  check_out: string | null;
  minutes_late: number;
  minutes_early: number;
  overtime: boolean;
  notes: string | null;
}

export interface LeaveRecord {
  id: string;
  employee: string;
  start: string;
  end: string;
  type: string;
  days: number;
  half_day: boolean;
  status: string;
  reason: string | null;
}

export interface RosterRecord {
  id: string;
  date: string;
  employee: string;
  shift: string;
  notes: string | null;
}

export interface HospitalRecordRows {
  discharges: DischargeRecord;
  performed: ProcedureRecord;
  purchases: PurchaseRecord;
  expenses: ExpenseRecord;
  patients: PatientRecord;
  salaries: SalaryRecord;
  attendance: AttendanceRecord;
  leaves: LeaveRecord;
  rosters: RosterRecord;
}

export type HospitalRecordKind = keyof HospitalRecordRows;

/**
 * The owner's lock on each report (lib/store-locks). Discharges and procedures
 * done repeat what Cases and the Statement say, so one lock covers them all;
 * separate ones would leave a way round each other.
 */
export const RECORD_LOCK: Record<HospitalRecordKind, string> = {
  discharges: "report.cases",
  performed: "report.cases",
  purchases: "report.purchases",
  expenses: "report.expenses",
  patients: "report.patients",
  salaries: "report.payroll",
  attendance: "report.attendance",
  leaves: "report.leaves",
  rosters: "report.rosters",
};

export const isHospitalRecordKind = (k: unknown): k is HospitalRecordKind =>
  typeof k === "string" && Object.prototype.hasOwnProperty.call(RECORD_LOCK, k);

/** The dates on screen: plain days, and the same days as instants on the reader's clock. */
export interface RecordRange {
  from: string;
  to: string;
  fromISO: string;
  toISO: string;
}

export interface HospitalRecords<K extends HospitalRecordKind = HospitalRecordKind> {
  rows: HospitalRecordRows[K][];
  /** How many there are in all; `rows` stops at RECORD_ROW_CAP. */
  count: number;
  /** Over every record in range, not only the rows sent. */
  figures: RecordFigure[];
}

/** One figure above the list. `money` ones are shown in the store's currency. */
export interface RecordFigure {
  label: string;
  value: number;
  money?: boolean;
}

/** Rows sent to the screen; the figures cover everything in range. */
export const RECORD_ROW_CAP = 3000;

const r2 = (n: number) => Math.round(n * 100) / 100;
const sum = <T,>(rows: T[], f: (r: T) => number) => r2(rows.reduce((s, r) => s + f(r), 0));
const count = <T,>(rows: T[], f: (r: T) => boolean) => rows.filter(f).length;
const money = (label: string, value: number): RecordFigure => ({ label, value, money: true });

const FIGURES: { [K in HospitalRecordKind]: (rows: HospitalRecordRows[K][]) => RecordFigure[] } = {
  discharges: (rows) => {
    const net = sum(rows, (r) => r.net);
    return [
      { label: "Discharges", value: rows.length },
      money("Procedure fees", sum(rows, (r) => r.fee)),
      money("Goods, at cost", sum(rows, (r) => r.included_goods + r.added_goods)),
      money("Tests and charges", sum(rows, (r) => r.tests_cost + r.doctor + r.hospital + r.staff + r.other)),
      money(net < 0 ? "Net (loss)" : "Net", net),
    ];
  },
  performed: (rows) => [
    { label: "Procedures done", value: rows.length },
    money("Total fees", sum(rows, (r) => r.fee)),
  ],
  purchases: (rows) => [
    { label: "Lines bought", value: rows.length },
    money("Goods", sum(rows, (r) => r.total - r.extra)),
    money("Expenses and tax", sum(rows, (r) => r.extra)),
    money("Total cost", sum(rows, (r) => r.total)),
  ],
  expenses: (rows) => {
    const outside = sum(rows.filter((r) => !r.in_profit), (r) => r.amount);
    return [
      { label: "Expenses", value: rows.length },
      money("Total amount", sum(rows, (r) => r.amount)),
      // Named, or this total and the Statement's would look like a mistake.
      ...(outside ? [money("Not counted in profit", outside)] : []),
    ];
  },
  patients: (rows) => [{ label: "New patients", value: rows.length }],
  salaries: (rows) => {
    const drafts = count(rows, (r) => r.status === "draft");
    return [
      { label: "Salary slips", value: rows.length },
      money("Paid", sum(rows.filter((r) => r.status === "paid"), (r) => r.net)),
      money("Waiting to be paid", sum(rows.filter((r) => r.status === "finalized"), (r) => r.net)),
      ...(drafts ? [{ label: "Still drafts", value: drafts }] : []),
    ];
  },
  attendance: (rows) => [
    { label: "Present", value: count(rows, (r) => r.status === "present") },
    { label: "Absent", value: count(rows, (r) => r.status === "absent") },
    { label: "On leave", value: count(rows, (r) => r.status === "leave") },
    { label: "Came late", value: count(rows, (r) => r.minutes_late > 0) },
  ],
  leaves: (rows) => [
    { label: "Approved", value: count(rows, (r) => r.status === "approved") },
    { label: "Pending", value: count(rows, (r) => r.status === "pending") },
    { label: "Approved days", value: sum(rows.filter((r) => r.status === "approved"), (r) => r.days) },
  ],
  rosters: (rows) => [
    { label: "Morning", value: count(rows, (r) => r.shift === "morning") },
    { label: "Evening", value: count(rows, (r) => r.shift === "evening") },
    { label: "Night", value: count(rows, (r) => r.shift === "night") },
  ],
};

/** Every record in range → what the screen is sent. */
export function hospitalRecords<K extends HospitalRecordKind>(kind: K, rows: HospitalRecordRows[K][]): HospitalRecords<K> {
  return { rows: rows.slice(0, RECORD_ROW_CAP), count: rows.length, figures: FIGURES[kind](rows) };
}
