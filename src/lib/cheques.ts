/**
 * Small cheque helpers shared by the server, the web screens and the desktop
 * (a copy lives in the desktop's `src/lib/cheques.ts` — keep the two in step).
 */

export interface ChequeDto {
  id: string;
  direction: "received" | "issued";
  cheque_number: string;
  bank_name: string | null;
  amount: number;
  cheque_date: string;
  status: "pending" | "cleared" | "bounced";
  party_id: string | null;
  person_name: string;
  account_id: string | null;
  account_name: string | null;
  cleared_at: string | null;
  bounced_at: string | null;
  notes: string | null;
  created_at: string;
  /**
   * What it is tied to: "ledger" — it settled their khata (a bounce puts it
   * back); "party" — whose cheque it is, nothing on the khata; "none" — on
   * nobody's books. Optional: an older server doesn't send it.
   */
  link?: "ledger" | "party" | "none";
  /** Paid towards it in parts so far. Optional: an older server doesn't send it. */
  paid_amount?: number;
  /** Those parts, oldest first. */
  payments?: ChequePaymentDto[];
}

/** Money paid towards a cheque instead of banking it. */
export interface ChequePaymentDto {
  id: string;
  amount: number;
  /** yyyy-mm-dd */
  date: string;
  account_id: string;
  account_name: string | null;
  notes: string | null;
}

export interface ChequePaymentCreate {
  /** Made by the screen: the same payment sent twice is saved once. */
  id: string;
  amount: number;
  account_id: string | null;
  date: string;
  notes: string | null;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** What is still to come on a cheque after the payments made towards it. */
export const chequeLeft = (c: { amount: number; paid_amount?: number }) => Math.max(0, r2(c.amount - (c.paid_amount ?? 0)));

/** The same for a cheque read straight from the database with its payments. */
export const chequeRowLeft = (c: { amount: unknown; payments: { amount: unknown }[] }) =>
  chequeLeft({ amount: Number(c.amount), paid_amount: c.payments.reduce((a, p) => a + Number(p.amount), 0) });

/** Cleared by its payments adding up to it, not by the bank. */
export const paidInParts = (c: { status: string; amount: number; paid_amount?: number }) =>
  c.status === "cleared" && (c.paid_amount ?? 0) > 0 && chequeLeft(c) === 0;

/**
 * What a bounce puts back when `paid` was already handed over in parts. That
 * money stays good, so it covers what the cheque had settled in order: the
 * bills it paid (oldest first), then goods taken against its excess, then the
 * excess still held as credit. Everything it doesn't reach goes back. With
 * nothing paid, everything goes back.
 */
export function bounceShares(paid: number, settled: number[], setOff: number[], credit: number[]) {
  let cover = Math.max(0, paid);
  const back = (amount: number) => {
    const kept = Math.min(cover, amount);
    cover = r2(cover - kept);
    return r2(amount - kept);
  };
  return { settled: settled.map(back), setOff: setOff.map(back), credit: credit.map(back) };
}

/** "Cheque #123456 (HBL) dated 05 Oct 2026" — written onto the khata entries. */
export function chequeLabel(c: { cheque_number: string; bank_name: string | null; cheque_date: string }): string {
  const [y, m, d] = c.cheque_date.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const when = y && m && d ? `${String(d).padStart(2, "0")} ${months[m - 1]} ${y}` : c.cheque_date;
  return `Cheque #${c.cheque_number}${c.bank_name ? ` (${c.bank_name})` : ""} dated ${when}`;
}

/**
 * Whole days from today to a yyyy-mm-dd date: 0 today, negative once past.
 * Both ends are taken as calendar days in UTC, the way `@db.Date` stores them,
 * so the count doesn't flip at some odd hour.
 */
export function daysUntil(isoDate: string, now: Date = new Date()): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  const target = Date.UTC(y, (m ?? 1) - 1, d ?? 1);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

/** "in 3 days", "today", "2 days overdue". */
export function dueLabel(days: number): string {
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  if (days > 0) return `due in ${days} days`;
  return days === -1 ? "1 day overdue" : `${-days} days overdue`;
}

/** Who and which ledger a cheque can be linked to (chequeLinkOptionsAction). */
export interface ChequeLinkOptions {
  parties: { id: string; party_number?: number | null; name: string; phone: string | null; is_customer: boolean; is_supplier: boolean }[];
  /** Open ledger accounts facing the cheque's way: received → they owe the shop; issued → the shop owes them. */
  ledgers: { key: string; party_number?: number | null; name: string; phone: string | null; party_id: string | null; remaining: number; debt_ids: string[] }[];
}

/** What a cheque is linked to when it is added or linked on the Cheques page. */
export type ChequeLink =
  | { kind: "none"; name?: string | null }
  | { kind: "party"; party_id: string }
  | { kind: "ledger"; debt_ids: string[] };

/** A cheque added on the Cheques page. */
export interface ChequeCreate {
  direction: "received" | "issued";
  cheque_number: string;
  bank_name: string | null;
  cheque_date: string;
  amount: number;
  notes: string | null;
  link: ChequeLink;
}

/** The name to show for a cheque — one added on its own may have none. */
export const chequeWho = (c: { person_name: string; cheque_number: string }) => c.person_name || "No name";
