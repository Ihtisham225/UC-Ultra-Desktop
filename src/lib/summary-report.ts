/**
 * Reports → Summary: every entry of a period on one sheet — sales, returns,
 * the ledger both ways, purchases, expenses, wages, assets — with the account
 * each went through. One set of rows, three ways to read it (every entry, one
 * line per name, totals only), so the three can never disagree.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop (pinned by its
 * src/test/summary-report.test.ts).
 */
import type { AccountReportRow, SummaryKind, SummaryRow } from "@/lib/more-reports";

export type SectionKey =
  | "sales" | "returns" | "received" | "paid" | "purchases" | "supplier_returns"
  | "expenses" | "salaries" | "assets" | "ledger" | "other" | "moves";

const SECTION_OF: Record<SummaryKind, SectionKey> = {
  sale: "sales", sale_credit: "sales",
  refund: "returns", return_credit: "returns",
  ledger_in: "received", cheque_in: "received",
  ledger_out: "paid", cheque_out: "paid",
  purchase: "purchases", purchase_credit: "purchases",
  supplier_refund: "supplier_returns", supplier_return_credit: "supplier_returns",
  expense: "expenses",
  salary: "salaries",
  asset_bought: "assets", asset_credit: "assets", asset_sold: "assets",
  ledger_entry: "ledger",
  other_in: "other", other_out: "other",
  moved: "moves",
};

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "sales", label: "Sales" },
  { key: "returns", label: "Sale returns" },
  { key: "received", label: "Ledger & cheques received" },
  { key: "paid", label: "Ledger & cheques paid" },
  { key: "purchases", label: "Purchases" },
  { key: "supplier_returns", label: "Returns to suppliers" },
  { key: "expenses", label: "Expenses" },
  { key: "salaries", label: "Salaries" },
  { key: "assets", label: "Assets" },
  { key: "ledger", label: "Ledger entries (no money)" },
  { key: "other", label: "Other money in / out" },
  { key: "moves", label: "Transfers & cleared cheques" },
];

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A bounced cheque moved nothing: shown struck through, never added up. */
export const countsInSummary = (r: Pick<SummaryRow, "cheque_status">) => r.cheque_status !== "bounced";

/** "all", "cheque", "none" (no account), "ledger" (left unpaid) or an account's id. */
export function filterByAccount(rows: SummaryRow[], account: string): SummaryRow[] {
  if (account === "all") return rows;
  return rows.filter((r) =>
    account === "ledger" ? r.dir === "ledger"
    : r.dir === "ledger" ? false
    : account === "cheque" ? r.via === "cheque"
    : account === "none" ? !r.account_id && r.via !== "cheque"
    : r.account_id === account);
}

/** What an entry is called when nobody is named on it. */
export function entryName(r: SummaryRow): string {
  if (r.kind === "expense") return r.head || "Uncategorised expense";
  if (r.kind === "salary") return `Salary ${r.party_name ?? ""}`.trim();
  if (r.head) return r.head;
  if (r.party_name) return r.party_name;
  return r.kind === "sale" || r.kind === "sale_credit" || r.kind === "refund" ? "Walk-in" : "No name";
}

/* ---------- Every entry ---------- */

export interface EntryLine {
  row: SummaryRow;
  name: string;
  account: string;
  in: number;
  out: number;
  /** Left unpaid: what they owe the shop / what the shop owes them. */
  toReceive: number;
  toPay: number;
}

export interface SummaryTotals { in: number; out: number; toReceive: number; toPay: number }

export interface SummarySection extends SummaryTotals {
  key: SectionKey;
  label: string;
  lines: EntryLine[];
  /** Bills, payments… in the section; a bill paid two ways counts once. */
  count: number;
  /** Money moved between the shop's own accounts: never in the report's total. */
  internal: boolean;
}

/** The document a row belongs to, so a part-paid bill is one line, not two. */
const docOf = (r: SummaryRow): string | null =>
  r.kind === "sale" || r.kind === "sale_credit" ? (r.sale_id ? `sale:${r.sale_id}` : null)
  : r.kind === "purchase" || r.kind === "purchase_credit" ? (r.purchase_id ? `purchase:${r.purchase_id}` : null)
  : r.kind === "asset_bought" || r.kind === "asset_credit" ? (r.asset_id ? `asset:${r.asset_id}` : null)
  : null;

const lineOf = (r: SummaryRow): EntryLine => ({
  row: r,
  name: entryName(r),
  account: r.via_label,
  in: r.dir === "in" ? r.amount : 0,
  out: r.dir === "out" ? r.amount : 0,
  toReceive: r.dir === "ledger" && r.owed !== "by_you" ? r.amount : 0,
  toPay: r.dir === "ledger" && r.owed === "by_you" ? r.amount : 0,
});

function addUp(lines: EntryLine[]): SummaryTotals {
  const t = { in: 0, out: 0, toReceive: 0, toPay: 0 };
  for (const l of lines) {
    if (!countsInSummary(l.row)) continue;
    t.in += l.in; t.out += l.out; t.toReceive += l.toReceive; t.toPay += l.toPay;
  }
  return { in: r2(t.in), out: r2(t.out), toReceive: r2(t.toReceive), toPay: r2(t.toPay) };
}

/** The entries under their headings, oldest first. Empty headings are left out. */
export function summarySections(rows: SummaryRow[]): SummarySection[] {
  const bySection = new Map<SectionKey, SummaryRow[]>();
  for (const r of rows) {
    if (!(r.amount > 0)) continue;
    const key = SECTION_OF[r.kind];
    const list = bySection.get(key);
    if (list) list.push(r); else bySection.set(key, [r]);
  }
  return SECTIONS.flatMap(({ key, label }) => {
    const list = bySection.get(key);
    if (!list) return [];
    const lines: EntryLine[] = [];
    const paidLine = new Map<string, EntryLine>();
    // Money first, so what was left unpaid can join the bill's own line.
    for (const r of list) {
      if (r.dir === "ledger") continue;
      const line = lineOf(r);
      const doc = docOf(r);
      if (doc && !paidLine.has(doc)) paidLine.set(doc, line);
      lines.push(line);
    }
    for (const r of list) {
      if (r.dir !== "ledger") continue;
      const doc = docOf(r);
      const paid = doc ? paidLine.get(doc) : undefined;
      if (!paid) { lines.push(lineOf(r)); continue; }
      const credit = lineOf(r);
      paid.toReceive = r2(paid.toReceive + credit.toReceive);
      paid.toPay = r2(paid.toPay + credit.toPay);
    }
    lines.sort((a, b) =>
      a.row.date.localeCompare(b.row.date) ||
      (a.row.ref ?? "").localeCompare(b.row.ref ?? "", undefined, { numeric: true }) ||
      a.name.localeCompare(b.name));
    const docs = new Set(lines.map((l) => docOf(l.row) ?? l.row.id));
    return [{ key, label, lines, count: docs.size, internal: key === "moves", ...addUp(lines) }];
  });
}

export function summaryTotals(sections: SummarySection[]): SummaryTotals {
  const t = { in: 0, out: 0, toReceive: 0, toPay: 0 };
  for (const s of sections) {
    if (s.internal) continue;
    t.in += s.in; t.out += s.out; t.toReceive += s.toReceive; t.toPay += s.toPay;
  }
  return { in: r2(t.in), out: r2(t.out), toReceive: r2(t.toReceive), toPay: r2(t.toPay) };
}

/* ---------- One line per name ---------- */

export type NameColumn =
  | "sale" | "return" | "received" | "paid" | "purchase" | "expense" | "asset"
  | "supplier_return" | "asset_sold" | "to_receive" | "to_pay" | "other_in" | "other_out";

/** `always`: the daily report's own columns; the rest appear only when used. */
export const NAME_COLUMNS: { key: NameColumn; label: string; always: boolean }[] = [
  { key: "sale", label: "Sale", always: true },
  { key: "return", label: "Return", always: true },
  { key: "received", label: "Received", always: true },
  { key: "paid", label: "Paid", always: true },
  { key: "purchase", label: "Purchase", always: true },
  { key: "supplier_return", label: "Supplier return", always: false },
  { key: "expense", label: "Expense", always: true },
  { key: "asset", label: "Asset", always: true },
  { key: "asset_sold", label: "Asset sold", always: false },
  { key: "to_receive", label: "They owe", always: false },
  { key: "to_pay", label: "You owe", always: false },
  { key: "other_in", label: "Other in", always: false },
  { key: "other_out", label: "Other out", always: false },
];

function columnOf(r: SummaryRow): NameColumn | null {
  switch (r.kind) {
    case "sale": case "sale_credit": return "sale";
    case "refund": case "return_credit": return "return";
    case "ledger_in": case "cheque_in": return "received";
    case "ledger_out": case "cheque_out": return "paid";
    case "purchase": case "purchase_credit": return "purchase";
    case "supplier_refund": case "supplier_return_credit": return "supplier_return";
    case "expense": case "salary": return "expense";
    case "asset_bought": case "asset_credit": return "asset";
    case "asset_sold": return "asset_sold";
    case "ledger_entry": return r.owed === "by_you" ? "to_pay" : "to_receive";
    case "other_in": return "other_in";
    case "other_out": return "other_out";
    case "moved": return null;
  }
}

export interface NameLine {
  key: string;
  name: string;
  account: string;
  amounts: Partial<Record<NameColumn, number>>;
}

export interface NameSummary {
  lines: NameLine[];
  columns: typeof NAME_COLUMNS;
  totals: Partial<Record<NameColumn, number>>;
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * One line per name AND account, a column per kind of entry. Cheques are one
 * "Cheque" line per person whatever their numbers. Money between the shop's
 * own accounts belongs to nobody, so it is not here.
 */
export function summaryByName(rows: SummaryRow[]): NameSummary {
  type Person = { name: string; first: number; accounts: Map<string, NameLine & { last: boolean }> };
  const people = new Map<string, Person>();
  const totals: NameSummary["totals"] = {};
  const order = new Map(SECTIONS.map((s, i) => [s.key, i]));
  for (const r of rows) {
    const column = columnOf(r);
    if (!column || !(r.amount > 0) || !countsInSummary(r)) continue;
    const name = entryName(r);
    const own = r.kind === "expense" || !!r.head;
    const who = own ? `${SECTION_OF[r.kind]}:${norm(name)}`
      : r.party_key ? `${r.kind === "salary" ? "salary:" : ""}${r.party_key}`
      : `none:${norm(name)}`;
    const rank = order.get(SECTION_OF[r.kind]) ?? 99;
    const person = people.get(who) ?? { name, first: rank, accounts: new Map() };
    person.first = Math.min(person.first, rank);
    people.set(who, person);
    const account = r.dir === "ledger" ? "On ledger" : r.via === "cheque" ? "Cheque" : r.via_label;
    const akey = r.dir === "ledger" ? "ledger" : r.via === "cheque" ? "cheque" : r.account_id ?? `none:${r.via_label}`;
    const line = person.accounts.get(akey) ?? { key: `${who}|${akey}`, name: person.name, account, amounts: {}, last: r.dir === "ledger" };
    line.amounts[column] = r2((line.amounts[column] ?? 0) + r.amount);
    person.accounts.set(akey, line);
    totals[column] = r2((totals[column] ?? 0) + r.amount);
  }
  const lines = [...people.values()]
    .sort((a, b) => a.first - b.first || a.name.localeCompare(b.name))
    .flatMap((p) => [...p.accounts.values()]
      .sort((a, b) => Number(a.last) - Number(b.last) || a.account.localeCompare(b.account))
      .map(({ key, name, account, amounts }) => ({ key, name, account, amounts })));
  return { lines, columns: NAME_COLUMNS.filter((c) => c.always || totals[c.key]), totals };
}

/* ---------- What each account holds ---------- */

export interface AccountBox {
  accounts: AccountReportRow[];
  total: { opening: number; money_in: number; money_out: number; closing: number };
  /** Money in the report that sits in no account: cheques taken / given, and entries saved without one. */
  loose: { label: string; in: number; out: number }[];
}

export function accountBox(accounts: AccountReportRow[], rows: SummaryRow[], account: string): AccountBox {
  const shown = account === "all" ? accounts : accounts.filter((a) => a.id === account);
  const sum = (k: "opening" | "money_in" | "money_out" | "closing") => r2(shown.reduce((s, a) => s + a[k], 0));
  const loose = [
    { label: "Cheques, on the day taken or given", match: (r: SummaryRow) => r.via === "cheque" },
    { label: "Saved without an account", match: (r: SummaryRow) => r.via !== "cheque" && !r.account_id },
  ].map(({ label, match }) => {
    const list = rows.filter((r) => r.dir !== "ledger" && r.kind !== "moved" && countsInSummary(r) && match(r));
    return {
      label,
      in: r2(list.reduce((s, r) => s + (r.dir === "in" ? r.amount : 0), 0)),
      out: r2(list.reduce((s, r) => s + (r.dir === "out" ? r.amount : 0), 0)),
    };
  }).filter((l) => l.in > 0 || l.out > 0);
  return {
    accounts: shown,
    total: { opening: sum("opening"), money_in: sum("money_in"), money_out: sum("money_out"), closing: sum("closing") },
    loose,
  };
}
