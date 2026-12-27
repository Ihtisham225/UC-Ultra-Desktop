/**
 * Reports → Balance sheet: everything the shop has against everything it owes,
 * on one page, totals only. What is left after the debts is the owner's share.
 *
 * The app keeps no opening capital, so "Opening capital & earlier profit" is
 * what is LEFT once everything else is known — the two sides therefore always
 * agree, and agreeing proves nothing about the entries. The page says so.
 *
 * Figures are as of NOW (stock on a past day can't be trusted: imported history
 * never moved stock). Only the profit line follows the page's From / To.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop app (`src/lib/balance-sheet.ts`).
 */

import { businessWords } from "./business-word";

/** Which report a line's details are on (the Reports page's tab values). */
export type SheetTab = "accounts" | "inventory" | "assets" | "ledger" | "cheques" | "pnl";

export interface SheetLedgerTotal {
  amount: number;
  people: number;
}

/** What the server works out; the page only arranges it. */
export interface BalanceSheetData {
  /** Every account with money in it; below zero = overdrawn. */
  accounts: { id: string; name: string; balance: number }[];
  /** Cheques already counted on a ledger whose money hasn't moved yet. */
  cheques_received: { amount: number; count: number };
  cheques_given: { amount: number; count: number };
  /** Waiting cheques on no ledger: not counted, only mentioned. */
  cheques_unlinked: number;
  stock: {
    /** Stock above zero at average purchase cost. */
    value: number;
    /** Items below zero, counted as 0. */
    negative: number;
    /** Items in stock with no purchase cost, counted as 0. */
    uncosted: number;
    /** Archived items that still hold stock, left out. */
    archived: number;
  };
  /** Book value of what the shop still owns, per category. */
  assets: { category: string | null; value: number }[];
  customers_owe: SheetLedgerTotal;
  suppliers_owe: SheetLedgerTotal;
  owed_to_suppliers: SheetLedgerTotal;
  owed_to_customers: SheetLedgerTotal;
  /** Investors' money and profit the shop is holding. */
  investors: number;
  /** Net profit of the page's From / To (lib/pnl). */
  profit: number;
}

export interface SheetLine {
  key: string;
  label: string;
  amount: number;
  note?: string;
  tab?: SheetTab;
}

export interface SheetSection {
  key: string;
  label: string;
  lines: SheetLine[];
  total: number;
}

export interface BalanceSheet {
  /** What the shop has. */
  has: SheetSection[];
  hasTotal: number;
  /** What it owes to others. */
  owes: SheetSection[];
  owesTotal: number;
  equity: SheetSection;
  /** has − owes: what the business is worth to its owner. */
  ownersShare: number;
  /** Always equal to hasTotal. */
  rightTotal: number;
  warnings: string[];
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (rows: { amount: number }[]) => r2(rows.reduce((a, l) => a + l.amount, 0));
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

/** `current`: the page's period runs up to today, so all other profit is EARLIER profit. */
export function buildBalanceSheet(d: BalanceSheetData, current: boolean): BalanceSheet {
  const section = (key: string, label: string, lines: SheetLine[]): SheetSection => {
    const kept = lines.filter((l) => l.amount !== 0);
    return { key, label, lines: kept, total: sum(kept) };
  };
  const people = (t: SheetLedgerTotal, one: string) => (t.people ? count(t.people, one) : undefined);

  const has = [
    section("cash", "Cash & banks", [
      ...d.accounts.filter((a) => a.balance > 0).map((a): SheetLine => ({ key: `account:${a.id}`, label: a.name, amount: r2(a.balance), tab: "accounts" })),
      { key: "cheques-in", label: "Cheques received, not cleared yet", amount: r2(d.cheques_received.amount), note: count(d.cheques_received.count, "cheque"), tab: "cheques" },
    ]),
    section("stock", "Stock", [
      { key: "stock", label: "Stock in hand", amount: r2(d.stock.value), note: "At purchase cost", tab: "inventory" },
    ]),
    section("assets", "Fixed assets", d.assets.map((a): SheetLine => ({
      key: `asset:${a.category ?? ""}`, label: a.category || "Other assets", amount: r2(a.value), tab: "assets",
    }))),
    section("receive", "To receive", [
      { key: "customers-owe", label: "Customers", amount: r2(d.customers_owe.amount), note: people(d.customers_owe, "customer"), tab: "ledger" },
      { key: "suppliers-owe", label: "Suppliers", amount: r2(d.suppliers_owe.amount), note: people(d.suppliers_owe, "supplier"), tab: "ledger" },
    ]),
  ].filter((s) => s.lines.length);

  const owes = [
    section("pay", "To pay", [
      { key: "owed-suppliers", label: "Suppliers & others", amount: r2(d.owed_to_suppliers.amount), note: d.owed_to_suppliers.people ? count(d.owed_to_suppliers.people, "person", "people") : undefined, tab: "ledger" },
      { key: "owed-customers", label: "Customers' money held", amount: r2(d.owed_to_customers.amount), note: people(d.owed_to_customers, "customer"), tab: "ledger" },
      { key: "cheques-out", label: "Cheques given, not cleared yet", amount: r2(d.cheques_given.amount), note: count(d.cheques_given.count, "cheque"), tab: "cheques" },
      ...d.accounts.filter((a) => a.balance < 0).map((a): SheetLine => ({ key: `account:${a.id}`, label: `${a.name} (overdrawn)`, amount: r2(-a.balance), tab: "accounts" })),
      { key: "investors", label: "Investors' money held", amount: r2(d.investors) },
    ]),
  ].filter((s) => s.lines.length);

  const hasTotal = sum(has.map((s) => ({ amount: s.total })));
  const owesTotal = sum(owes.map((s) => ({ amount: s.total })));
  const ownersShare = r2(hasTotal - owesTotal);
  const profit = r2(d.profit);
  const equityLines: SheetLine[] = [
    {
      key: "capital",
      label: current ? "Opening capital & earlier profit" : "Capital & profit of other dates",
      amount: r2(ownersShare - profit),
      note: "Worked out: what is left after the other lines",
    },
    { key: "profit", label: profit < 0 ? "Loss for the period" : "Profit for the period", amount: profit, tab: "pnl" },
  ];

  const warnings: string[] = [];
  if (d.stock.negative) warnings.push(`${count(d.stock.negative, "item")} with stock below zero counted as 0.`);
  if (d.stock.uncosted) warnings.push(`${count(d.stock.uncosted, "item")} in stock with no purchase cost counted as 0.`);
  if (d.stock.archived) warnings.push(`${count(d.stock.archived, "archived item")} still holding stock left out.`);
  if (d.cheques_unlinked) warnings.push(`${count(d.cheques_unlinked, "waiting cheque")} not on any ledger left out.`);

  return {
    has, hasTotal, owes, owesTotal,
    equity: { key: "equity", label: "Owner's share", lines: equityLines, total: ownersShare },
    ownersShare,
    rightTotal: r2(owesTotal + ownersShare),
    warnings,
  };
}

export interface SheetCsvRow { side: string; section: string; label: string; amount: number }

/** The sheet as flat rows, with its totals, for the CSV. */
export function sheetCsvRows(s: BalanceSheet): SheetCsvRow[] {
  const flat = (side: string, sections: SheetSection[]) =>
    sections.flatMap((x) => [
      ...x.lines.map((l) => ({ side, section: x.label, label: l.label, amount: l.amount })),
      { side, section: x.label, label: `Total ${x.label}`, amount: x.total },
    ]);
  const right = "Where it came from";
  return [
    ...flat(`What the ${businessWords().one} has`, s.has),
    { side: `What the ${businessWords().one} has`, section: "", label: "Total", amount: s.hasTotal },
    ...flat(right, [...s.owes, s.equity]),
    { side: right, section: "", label: "Total", amount: s.rightTotal },
  ];
}
