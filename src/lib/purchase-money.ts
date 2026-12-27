/**
 * Who a purchase's expenses (transport, loading…) were paid to.
 *
 * Usually the supplier: they are on the supplier's bill, and unpaid they are
 * owed to the supplier like the goods. "Someone else" (`expenses_paid_apart`)
 * means the shop paid the driver itself, from `expenses_account_id`: that money
 * is already spent and is never the supplier's.
 *
 * ⚠️ Either way `total` is what the goods COST (goods + tax + expenses) and
 * `paid_amount` is ALL the money that left, the expenses included. So cost,
 * profit and "total − paid = what the supplier is owed" need no change
 * anywhere, and an older terminal reads such a purchase correctly. Anything
 * that names WHO was paid, or from WHICH account, must go through here.
 *
 * Pure — ⚠️ COPIED verbatim to the desktop.
 */
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export interface PurchaseMoneyRow {
  total?: unknown;
  paid_amount?: unknown;
  /** The lines' own expenses, without tax. */
  expenses_total?: unknown;
  expenses_paid_apart?: boolean | null;
  account_id?: string | null;
  expenses_account_id?: string | null;
}

/** The expenses paid to someone other than the supplier; 0 when they are on the supplier's bill. */
export function expensesApart(p: Pick<PurchaseMoneyRow, "expenses_total" | "expenses_paid_apart">): number {
  return p.expenses_paid_apart ? round2(Math.max(0, num(p.expenses_total))) : 0;
}

/**
 * What to store as `paid_amount`. `sent` is all the money handed over, the
 * expenses included; null = everything is paid. Expenses paid apart are gone
 * already, so it is never less than those.
 */
export function storedPaid(total: number, sent: number | null | undefined, apart: number): number {
  return round2(Math.min(Math.max(sent ?? total, Math.min(apart, total)), total));
}

/** The money that left, by who got it. */
export function purchaseMoney(p: PurchaseMoneyRow): {
  supplier: { amount: number; account_id: string | null };
  expenses: { amount: number; account_id: string | null };
} {
  const paid = round2(Math.max(0, num(p.paid_amount)));
  const expenses = Math.min(expensesApart(p), paid);
  return {
    supplier: { amount: round2(paid - expenses), account_id: p.account_id ?? null },
    expenses: { amount: expenses, account_id: expenses > 0 ? p.expenses_account_id ?? null : null },
  };
}

/** The purchase as the supplier sees it: their bill, what they got, what they are owed. */
export function supplierSide(p: PurchaseMoneyRow): { total: number; paid: number; due: number } {
  const total = round2(num(p.total) - expensesApart(p));
  const paid = Math.min(purchaseMoney(p).supplier.amount, total);
  return { total, paid, due: round2(Math.max(0, total - paid)) };
}
