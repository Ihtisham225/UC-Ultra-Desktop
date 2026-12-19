import { describe, expect, it } from "vitest";
import { buildBalanceSheet, sheetCsvRows, type BalanceSheetData } from "@/lib/balance-sheet";

/** The sheet a shop's old software printed over 11 pages, as totals. */
const sample: BalanceSheetData = {
  accounts: [{ id: "c", name: "Cash", balance: 9340 }],
  cheques_received: { amount: 0, count: 0 },
  cheques_given: { amount: 0, count: 0 },
  cheques_unlinked: 0,
  stock: { value: 6062746.81, negative: 0, uncosted: 0, archived: 0 },
  assets: [{ category: "Vehicles", value: 2022000 }],
  customers_owe: { amount: 15926663.86, people: 300 },
  suppliers_owe: { amount: 7974857.52, people: 1 },
  owed_to_suppliers: { amount: 21998168.37, people: 7 },
  owed_to_customers: { amount: 0, people: 0 },
  investors: 0,
  profit: 163319.54,
};

describe("balance sheet", () => {
  it("gives the same totals as the old software's sheet", () => {
    const s = buildBalanceSheet(sample, true);
    expect(s.hasTotal).toBe(31995608.19);
    expect(s.rightTotal).toBe(31995608.19);
    expect(s.ownersShare).toBe(9997439.82);
    // Its opening equity + retained earnings.
    expect(s.equity.lines.find((l) => l.key === "capital")?.amount).toBe(9834120.28);
  });

  it("puts an overdrawn account and cheques given with the debts, cheques received with the cash", () => {
    const s = buildBalanceSheet({
      ...sample,
      accounts: [{ id: "c", name: "Cash", balance: 100 }, { id: "b", name: "Bank", balance: -40 }],
      cheques_received: { amount: 25, count: 1 },
      cheques_given: { amount: 10, count: 2 },
    }, true);
    expect(s.has.find((x) => x.key === "cash")?.total).toBe(125);
    expect(s.owes[0].lines.find((l) => l.key === "account:b")?.amount).toBe(40);
    expect(s.owes[0].lines.find((l) => l.key === "cheques-out")?.amount).toBe(10);
    expect(s.rightTotal).toBe(s.hasTotal);
  });

  it("still balances when the shop owes more than it has, or made a loss", () => {
    const s = buildBalanceSheet({ ...sample, customers_owe: { amount: 0, people: 0 }, profit: -500 }, true);
    expect(s.ownersShare).toBeLessThan(0);
    expect(s.rightTotal).toBe(s.hasTotal);
    expect(s.equity.lines.find((l) => l.key === "profit")?.label).toBe("Loss for the period");
  });

  it("doesn't call later profit earlier profit when the period ended in the past", () => {
    expect(buildBalanceSheet(sample, true).equity.lines[0].label).toContain("earlier profit");
    expect(buildBalanceSheet(sample, false).equity.lines[0].label).not.toContain("earlier");
  });

  it("says what it left out", () => {
    const s = buildBalanceSheet({ ...sample, stock: { value: 1, negative: 705, uncosted: 1, archived: 2 }, cheques_unlinked: 3 }, true);
    expect(s.warnings).toHaveLength(4);
    expect(s.warnings[0]).toContain("705 items");
  });

  it("the CSV carries both totals", () => {
    expect(sheetCsvRows(buildBalanceSheet(sample, true)).filter((r) => r.label === "Total").map((r) => r.amount)).toEqual([31995608.19, 31995608.19]);
  });
});
