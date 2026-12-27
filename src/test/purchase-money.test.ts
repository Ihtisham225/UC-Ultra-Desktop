import { describe, expect, it } from "vitest";
import { expensesApart, purchaseMoney, storedPaid, supplierSide } from "@/lib/purchase-money";

const row = (paid: number, apart: boolean) => ({
  total: 2300, paid_amount: paid, expenses_total: 300, expenses_paid_apart: apart, account_id: "bank", expenses_account_id: "cash",
});

describe("who a purchase's expenses were paid to", () => {
  it("owes the supplier 2,300 when the expenses are on their bill", () => {
    expect(storedPaid(2300, 0, 0)).toBe(0);
    expect(supplierSide(row(0, false))).toEqual({ total: 2300, paid: 0, due: 2300 });
  });

  it("owes the supplier 2,000 when someone else got the 300", () => {
    expect(storedPaid(2300, 300, 300)).toBe(300);
    const r = row(300, true);
    expect(supplierSide(r)).toEqual({ total: 2000, paid: 0, due: 2000 });
    expect(purchaseMoney(r)).toEqual({ supplier: { amount: 0, account_id: "bank" }, expenses: { amount: 300, account_id: "cash" } });
  });

  it("splits a part payment and a full one by account", () => {
    expect(purchaseMoney(row(1300, true)).supplier.amount).toBe(1000);
    expect(supplierSide(row(1300, true)).due).toBe(1000);
    expect(purchaseMoney(row(2300, true))).toMatchObject({ supplier: { amount: 2000 }, expenses: { amount: 300 } });
    expect(supplierSide(row(2300, true)).due).toBe(0);
  });

  it("never stores less than the expenses already spent, nor more than the total", () => {
    expect(storedPaid(2300, 0, 300)).toBe(300); // an older terminal's "On credit"
    expect(storedPaid(2300, null, 300)).toBe(2300);
    expect(storedPaid(2300, 9999, 300)).toBe(2300);
  });

  it("reads a purchase from before the choice as the supplier's", () => {
    expect(expensesApart({ expenses_total: 300 })).toBe(0);
    expect(purchaseMoney({ paid_amount: 2300, expenses_total: 300, account_id: "bank" }).supplier.amount).toBe(2300);
  });
});
