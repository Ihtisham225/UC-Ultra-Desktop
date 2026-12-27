/**
 * Instalment (qist) sales: a schedule laid over an ordinary credit bill.
 *
 * ⚠️ The plan holds no money. Each instalment's state is worked out from what
 * has been paid on the bill's ledger row since the plan began, oldest first, so
 * a payment taken on any screen or till settles it and nothing can disagree.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop.
 */
import type { PrintDoc } from "./doc-html";
import { formatMoney } from "./format";
import { fmtDate } from "./date-format";

export type Frequency = "weekly" | "fortnightly" | "monthly";
export const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: "monthly", label: "Every month" },
  { value: "fortnightly", label: "Every 2 weeks" },
  { value: "weekly", label: "Every week" },
];

export interface ScheduleRow { due_date: string; amount: number }
export type InstalmentStatus = "paid" | "late" | "due" | "upcoming";
export interface InstalmentRow extends ScheduleRow { seq: number; paid: number; left: number; status: InstalmentStatus }

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The nth due date after the first. A month keeps its day, or ends on the month's last. */
export function dueDateAt(first: string, frequency: Frequency, n: number): string {
  const [y, m, d] = first.split("-").map(Number);
  if (frequency !== "monthly") {
    return new Date(Date.UTC(y, m - 1, d + n * (frequency === "weekly" ? 7 : 14))).toISOString().slice(0, 10);
  }
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Equal whole-unit instalments; the odd amount goes on the last. */
export function buildSchedule(total: number, count: number, first: string, frequency: Frequency): ScheduleRow[] {
  const n = Math.max(1, Math.min(120, Math.floor(count)));
  if (!(total > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(first)) return [];
  const each = total / n >= 1 ? Math.floor(total / n) : r2(total / n);
  return Array.from({ length: n }, (_, i) => ({
    due_date: dueDateAt(first, frequency, i),
    amount: i === n - 1 ? r2(total - each * (n - 1)) : each,
  }));
}

/** Spread what has been paid over the schedule, oldest first. */
export function applyPaid(rows: ScheduleRow[], paid: number, today: string): InstalmentRow[] {
  let pool = Math.max(0, r2(paid));
  return rows.map((r, i) => {
    const got = Math.min(pool, r.amount);
    pool = r2(pool - got);
    const left = r2(r.amount - got);
    return {
      ...r, seq: i + 1, paid: r2(got), left,
      status: left <= 0.004 ? "paid" : r.due_date < today ? "late" : r.due_date === today ? "due" : "upcoming",
    };
  });
}

export interface Guarantor { name: string; phone: string; cnic: string; address: string; relation: string }
export const BLANK_GUARANTOR: Guarantor = { name: "", phone: "", cnic: "", address: "", relation: "" };

export type PlanState = "active" | "late" | "completed" | "cancelled" | "bill_deleted";
export const PLAN_STATE_LABEL: Record<PlanState, string> = {
  active: "On time", late: "Late", completed: "Completed", cancelled: "Cancelled", bill_deleted: "Bill deleted",
};

export interface PlanDto {
  id: string;
  number: string;
  state: PlanState;
  customer_name: string;
  customer_phone: string | null;
  customer_cnic: string | null;
  customer_address: string | null;
  sale_id: string | null;
  /** The ledger row payments go to; null when the bill is gone. */
  debt_id: string | null;
  bill_number: string | null;
  items_text: string | null;
  frequency: Frequency;
  total: number;
  paid: number;
  left: number;
  late_amount: number;
  late_count: number;
  next_due: string | null;
  next_amount: number;
  /** What the ledger says is still owed on this bill. */
  ledger_left: number;
  guarantors: Guarantor[];
  notes: string | null;
  created_at: string;
  instalments: InstalmentRow[];
}

export function planState(status: string, hasDebt: boolean, rows: InstalmentRow[]): PlanState {
  if (status === "cancelled") return "cancelled";
  if (!hasDebt) return "bill_deleted";
  if (rows.every((r) => r.status === "paid")) return "completed";
  return rows.some((r) => r.status === "late") ? "late" : "active";
}

/** A credit bill (or ledger entry) that can go on instalments. */
export interface PlanSource {
  debt_id: string;
  sale_id: string | null;
  bill_number: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_address: string | null;
  remaining: number;
  created_at: string;
  items_text: string | null;
}

export interface SavePlanInput {
  /** Editing: what is already paid stays, the rest is laid out again. */
  id: string | null;
  debt_id: string;
  customer_phone: string;
  customer_cnic: string;
  customer_address: string;
  frequency: Frequency;
  schedule: ScheduleRow[];
  guarantors: Guarantor[];
  notes: string;
}

type Res = { ok: true } | { ok: false; error: string };
export interface InstalmentsApi {
  list: () => Promise<PlanDto[]>;
  sources: () => Promise<PlanSource[]>;
  save: (input: SavePlanInput) => Promise<{ ok: true; plan: PlanDto } | { ok: false; error: string }>;
  cancel: (id: string) => Promise<Res>;
  remove: (id: string) => Promise<Res>;
}

export function lateMessage(p: PlanDto, shopName: string, currency: string): string {
  const m = (n: number) => formatMoney(n, currency);
  const lines = [`Assalam-o-Alaikum ${p.customer_name},`, ""];
  if (p.late_amount > 0) {
    lines.push(`Your instalment${p.late_count > 1 ? "s" : ""} of ${m(p.late_amount)} to ${shopName} ${p.late_count > 1 ? "are" : "is"} late.`);
  } else if (p.next_due) {
    lines.push(`Your next instalment of ${m(p.next_amount)} to ${shopName} is due on ${fmtDate(p.next_due)}.`);
  }
  lines.push(`Paid so far: ${m(p.paid)}`, `Still to pay: ${m(p.left)}`, "", "Thank you!");
  return lines.join("\n");
}

export function planDoc(p: PlanDto, currency: string): PrintDoc {
  const m = (n: number) => formatMoney(n, currency);
  return {
    title: "INSTALMENT AGREEMENT",
    meta: [
      ["No.", p.number], ["Date", fmtDate(p.created_at)], ["Bill", p.bill_number],
      ["Customer", p.customer_name], ["Phone", p.customer_phone], ["CNIC", p.customer_cnic], ["Address", p.customer_address],
    ],
    columns: ["Due date", "Amount", "Paid", "Left"],
    rows: p.instalments.map((r) => [`${r.seq}. ${fmtDate(r.due_date)}`, m(r.amount), m(r.paid), m(r.left)]),
    sums: [
      { label: "Total on instalments", value: m(p.total) },
      { label: "Paid", value: m(p.paid) },
      { label: "Still to pay", value: m(p.left), big: true },
    ],
    paragraphs: [
      ...(p.items_text ? [{ heading: "Goods", text: p.items_text }] : []),
      ...p.guarantors.map((g, i) => ({
        heading: `Guarantor ${i + 1}`,
        text: [g.name, g.relation, g.cnic && `CNIC ${g.cnic}`, g.phone, g.address].filter(Boolean).join(" · "),
      })),
      ...(p.notes ? [{ heading: "Terms", text: p.notes }] : []),
    ],
    sign: ["Customer", ...(p.guarantors.length ? ["Guarantor"] : []), "Shop"],
  };
}
