import { describe, expect, it } from "vitest";
import type { SummaryRow } from "@/lib/more-reports";
import { accountBox, filterByAccount, summaryByName, summarySections, summaryTotals } from "@/lib/summary-report";
import { needsStoreCode, normalizeStoreLocks, SUMMARY_LOCK } from "@/lib/store-locks";

let n = 0;
const CASH = { via: "cash" as const, account_id: "cash", via_label: "Cash" };
const BANK = { via: "bank" as const, account_id: "bank", via_label: "Bank" };
const LEDGER = { dir: "ledger" as const, via: "none" as const, account_id: null, via_label: "On the ledger" };
const row = (r: Partial<SummaryRow> & Pick<SummaryRow, "kind" | "dir" | "amount">): SummaryRow => ({
  id: `r${++n}`, date: "2026-12-01", ref: null, party_key: null, party_name: null, party_phone: null, party_role: null,
  cheque_status: null, detail: null, sale_id: null, purchase_id: null, debt_id: null, ...CASH, ...r,
});
const person = (name: string) => ({ party_key: `party:${name}`, party_name: name });

/** The sample the owner agreed to. */
const sample: SummaryRow[] = [
  row({ kind: "sale", dir: "in", amount: 8500, sale_id: "1201", ref: "1201" }),
  row({ kind: "sale", dir: "in", amount: 5000, sale_id: "1202", ref: "1202", ...person("Karim Motors") }),
  row({ kind: "sale_credit", amount: 15000, owed: "to_you", sale_id: "1202", ref: "1202", ...person("Karim Motors"), ...LEDGER }),
  row({ kind: "sale", dir: "in", amount: 12000, sale_id: "1203", ref: "1203", ...person("Hamid Khan"), ...BANK }),
  row({ kind: "refund", dir: "out", amount: 1500, ...person("Hamid Khan") }),
  row({ kind: "ledger_in", dir: "in", amount: 30000, ...person("Bilal Traders"), ...BANK }),
  row({ kind: "ledger_out", dir: "out", amount: 6000, ...person("Filter Al Saud") }),
  row({ kind: "purchase", dir: "out", amount: 20000, purchase_id: "p45", ...person("ZIC Handler"), ...BANK }),
  row({ kind: "purchase_credit", amount: 30000, owed: "by_you", purchase_id: "p45", ...person("ZIC Handler"), ...LEDGER }),
  row({ kind: "expense", dir: "out", amount: 3000, head: "Milk" }),
  row({ kind: "expense", dir: "out", amount: 450, head: "MILK" }),
  row({ kind: "expense", dir: "out", amount: 6600, head: "Roti" }),
  row({ kind: "salary", dir: "out", amount: 20000, party_key: "employee:1", party_name: "Sajjad" }),
  row({ kind: "asset_bought", dir: "out", amount: 25000, head: "Air compressor", asset_id: "a1", ...BANK }),
];

describe("summary report", () => {
  it("adds up to the agreed sample", () => {
    const sections = summarySections(sample);
    expect(summaryTotals(sections)).toEqual({ in: 55500, out: 82550, toReceive: 15000, toPay: 30000 });
    expect(sections.map((s) => s.key)).toEqual(["sales", "returns", "received", "paid", "purchases", "expenses", "salaries", "assets"]);
  });

  it("puts a part-paid bill on one line, its unpaid part beside what was paid", () => {
    const sales = summarySections(sample)[0];
    expect(sales.lines).toHaveLength(3);
    expect(sales.lines[1]).toMatchObject({ name: "Karim Motors", account: "Cash", in: 5000, toReceive: 15000 });
    expect(sales.count).toBe(3);
  });

  it("counts a bill paid two ways once, and keeps both accounts", () => {
    const [s] = summarySections([
      row({ kind: "sale", dir: "in", amount: 100, sale_id: "x" }),
      row({ kind: "sale", dir: "in", amount: 200, sale_id: "x", ...BANK }),
      row({ kind: "sale_credit", amount: 50, owed: "to_you", sale_id: "x", ...LEDGER }),
    ]);
    expect(s.count).toBe(1);
    expect(s.lines.map((l) => [l.account, l.in, l.toReceive])).toEqual([["Cash", 100, 50], ["Bank", 200, 0]]);
  });

  it("gives one line per name and account, and the same totals as the entries", () => {
    const { lines, columns, totals } = summaryByName(sample);
    expect(totals).toEqual({ sale: 40500, return: 1500, received: 30000, paid: 6000, purchase: 50000, expense: 30050, asset: 25000 });
    expect(columns.map((c) => c.key)).toEqual(["sale", "return", "received", "paid", "purchase", "expense", "asset"]);
    expect(lines.filter((l) => l.name === "Milk")).toEqual([expect.objectContaining({ account: "Cash", amounts: { expense: 3450 } })]);
    expect(lines.filter((l) => l.name === "ZIC Handler").map((l) => l.account)).toEqual(["Bank", "On ledger"]);
    const t = summaryTotals(summarySections(sample));
    const moneyAndLedger = t.in + t.out + t.toReceive + t.toPay;
    expect(Object.values(totals).reduce((a, b) => a + b, 0)).toBe(moneyAndLedger);
  });

  it("a name used by an expense and a person stays two lines", () => {
    const { lines } = summaryByName([
      row({ kind: "expense", dir: "out", amount: 5, head: "Bilal" }),
      row({ kind: "ledger_in", dir: "in", amount: 7, ...person("Bilal") }),
    ]);
    expect(lines).toHaveLength(2);
  });

  it("never counts transfers, cleared cheques or bounced cheques", () => {
    const rows = [
      row({ kind: "moved", dir: "out", amount: 500, head: "Transfer to Bank" }),
      row({ kind: "moved", dir: "in", amount: 500, head: "Transfer from Cash", ...BANK }),
      row({ kind: "ledger_in", dir: "in", amount: 900, via: "cheque", account_id: null, via_label: "Cheque 1", cheque_status: "bounced", ...person("A") }),
      row({ kind: "ledger_in", dir: "in", amount: 40, via: "cheque", account_id: null, via_label: "Cheque 2", cheque_status: "pending", ...person("A") }),
    ];
    const sections = summarySections(rows);
    expect(summaryTotals(sections)).toMatchObject({ in: 40, out: 0 });
    expect(sections.find((s) => s.key === "moves")).toMatchObject({ in: 500, out: 500, internal: true });
    expect(summaryByName(rows).totals).toEqual({ received: 40 });
    expect(accountBox([], rows, "all").loose).toEqual([expect.objectContaining({ in: 40, out: 0 })]);
  });

  it("narrows to one account, leaving what was not paid out of it", () => {
    const cash = filterByAccount(sample, "cash");
    expect(summaryTotals(summarySections(cash))).toEqual({ in: 13500, out: 37550, toReceive: 0, toPay: 0 });
    expect(summaryTotals(summarySections(filterByAccount(sample, "ledger")))).toEqual({ in: 0, out: 0, toReceive: 15000, toPay: 30000 });
  });

  it("is locked whenever a report it repeats is locked", () => {
    expect(needsStoreCode(normalizeStoreLocks(["report.payments"]), SUMMARY_LOCK)).toBe(true);
    expect(needsStoreCode(normalizeStoreLocks(["report.inventory"]), SUMMARY_LOCK)).toBe(false);
    expect(normalizeStoreLocks([])).toEqual([]);
  });
});
