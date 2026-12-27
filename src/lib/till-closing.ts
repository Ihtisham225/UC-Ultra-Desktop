/**
 * Till closing: open the drawer with what is in it, sell, count it at the end.
 * The arithmetic, the shapes and the slip. Pure; the server half is
 * till-closing/actions. ⚠️ COPIED verbatim to the desktop.
 */
import type { PrintDoc } from "./doc-html";
import { formatMoney } from "./format";
import { fmtDateTime } from "./date-format";

/** Notes and coins offered on the count, per currency. Others count a total. */
const NOTES: Record<string, number[]> = {
  PKR: [5000, 1000, 500, 100, 75, 50, 20, 10, 5, 2, 1],
  INR: [500, 200, 100, 50, 20, 10, 5, 2, 1],
  AED: [1000, 500, 200, 100, 50, 20, 10, 5, 1, 0.5, 0.25],
  SAR: [500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25],
  USD: [100, 50, 20, 10, 5, 1, 0.25, 0.1, 0.05, 0.01],
};
export const notesFor = (currency: string): number[] => NOTES[currency.toUpperCase()] ?? [];

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The total of a count of notes; blanks and rubbish count as none. */
export function countTotal(counts: Record<string, number | string>): number {
  return r2(Object.entries(counts).reduce((s, [note, n]) => {
    const q = Number(n);
    return s + (Number.isFinite(q) && q > 0 ? Number(note) * q : 0);
  }, 0));
}

export interface TillLine { key: string; label: string; amount: number }

export interface TillTxn { kind: string; amount: number; /** yyyy-mm-dd it belongs to */ date: string }

const LABEL: Record<string, [inLabel: string, outLabel: string]> = {
  sale: ["Sales", "Bills taken back"],
  debt: ["Received on the ledger", "Paid on the ledger"],
  refund: ["Refunds from suppliers", "Refunds to customers"],
  purchase: ["Purchases reversed", "Purchases"],
  expense: ["Expenses reversed", "Expenses"],
  payroll: ["Wages returned", "Wages"],
  transfer: ["From another account", "To another account"],
  deposit: ["Money put in", "Money put in"],
  withdrawal: ["Money taken out", "Money taken out"],
  asset: ["Assets sold", "Assets bought"],
  zakat: ["Zakat", "Zakat"],
  adjustment: ["Adjustments", "Adjustments"],
};

/**
 * What should be in the drawer, and what it is made of.
 *
 * ⚠️ The total is opening + (balance now − balance when opened). Editing an old
 * bill deletes its money line and writes it again today, so adding up today's
 * lines would count that whole bill twice. Whatever the lines don't explain is
 * shown as changes to earlier entries.
 */
export function expectedCash(opening: number, balanceAtOpen: number, balanceNow: number, txns: TillTxn[], openedDay: string) {
  const moved = r2(balanceNow - balanceAtOpen);
  const sums = new Map<string, TillLine>();
  let explained = 0;
  for (const t of txns) {
    if (t.date < openedDay || !t.amount) continue;
    const incoming = t.amount > 0;
    const key = `${t.kind}.${incoming ? "in" : "out"}`;
    const line = sums.get(key) ?? { key, label: (LABEL[t.kind] ?? ["Other money in", "Other money out"])[incoming ? 0 : 1], amount: 0 };
    line.amount = r2(line.amount + t.amount);
    sums.set(key, line);
    explained += t.amount;
  }
  const rest = r2(moved - explained);
  const lines = [...sums.values()].sort((a, b) => b.amount - a.amount);
  if (Math.abs(rest) >= 0.01) lines.push({ key: "other", label: "Changes to earlier entries", amount: rest });
  return { expected: r2(opening + moved), lines };
}

export interface TillClosingDto {
  id: string;
  number: string;
  account_id: string;
  account_name: string;
  status: "open" | "closed";
  opened_at: string;
  opened_by: string;
  opening_cash: number;
  closed_at: string | null;
  closed_by: string | null;
  /** Null while open for someone who may not see it before counting. */
  expected: number | null;
  breakdown: TillLine[] | null;
  counted: number | null;
  difference: number | null;
  adjusted: boolean;
  taken_out: number;
  taken_to: string | null;
  denominations: Record<string, number> | null;
  notes: string | null;
}

export interface TillState {
  /** Cash accounts, each with what the next opening is likely to hold. */
  drawers: { id: string; name: string; suggested: number; open: TillClosingDto | null }[];
  /** Where cash taken out can go. */
  accounts: { id: string; name: string }[];
  history: TillClosingDto[];
  /** May see the expected figure before counting, correct the account and undo. */
  sees_expected: boolean;
}

export type TillResult = { ok: true; closing: TillClosingDto } | { ok: false; error: string };

export interface CloseTillInput {
  id: string;
  counted: number;
  denominations: Record<string, number> | null;
  taken_out: number;
  /** The account the taken cash goes to; null = the owner took it. */
  taken_to: string | null;
  /** Make the account's balance match the drawer. */
  adjust: boolean;
  notes: string;
}

export interface TillClosingApi {
  load: () => Promise<TillState>;
  open: (input: { account_id: string; opening_cash: number }) => Promise<TillResult>;
  close: (input: CloseTillInput) => Promise<TillResult>;
  remove: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/** "Short 120" / "Over 50" / "Exact". */
export function differenceText(diff: number, currency: string): string {
  if (Math.abs(diff) < 0.01) return "Exact";
  return `${diff < 0 ? "Short" : "Over"} ${formatMoney(Math.abs(diff), currency)}`;
}

export function tillClosingDoc(c: TillClosingDto, currency: string): PrintDoc {
  const m = (n: number) => formatMoney(n, currency);
  const counts = Object.entries(c.denominations ?? {}).filter(([, n]) => n > 0).sort((a, b) => Number(b[0]) - Number(a[0]));
  return {
    title: "TILL CLOSING",
    meta: [
      ["No.", c.number], ["Till", c.account_name],
      ["Opened", `${fmtDateTime(c.opened_at)} · ${c.opened_by}`],
      ["Closed", c.closed_at ? `${fmtDateTime(c.closed_at)} · ${c.closed_by ?? ""}` : null],
    ],
    ...(counts.length ? { columns: ["Note", "Count", "Amount"], rows: counts.map(([n, q]) => [n, String(q), m(Number(n) * q)]) } : {}),
    sums: [
      { label: "Opening cash", value: m(c.opening_cash) },
      ...(c.breakdown ?? []).map((l) => ({ label: l.label, value: m(l.amount) })),
      ...(c.expected != null ? [{ label: "Should be", value: m(c.expected) }] : []),
      ...(c.counted != null ? [{ label: "Counted", value: m(c.counted), big: true }] : []),
      ...(c.difference != null ? [{ label: "Difference", value: differenceText(c.difference, currency) }] : []),
      ...(c.taken_out > 0
        ? [{ label: `Taken out${c.taken_to ? ` to ${c.taken_to}` : ""}`, value: m(c.taken_out) }, { label: "Left in the till", value: m((c.counted ?? 0) - c.taken_out) }]
        : []),
    ],
    paragraphs: c.notes ? [{ heading: "Notes", text: c.notes }] : [],
    sign: ["Counted by", "Checked by"],
  };
}
