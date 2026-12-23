/**
 * Purchase tax: a % of each line's goods value. The shop sets the usual rate
 * (Settings → Shop), every new purchase line starts on it, and it can be
 * changed line by line.
 *
 * ⚠️ `purchase_items.expense_amount` INCLUDES the line's tax, and `tax_amount`
 * says how much of it that is. Tax paid on goods is part of what they cost, and
 * every landed-cost figure (profit, markup, cost at the till, investors) already
 * reads goods + expense_amount — so it counts everywhere without each of them
 * having to know about it. Anything SHOWING expenses must take the tax off
 * first, through `splitCharges`.
 *
 * Pure — ⚠️ COPIED verbatim to the desktop.
 */
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: number | string | null | undefined) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** The tax on a line's goods at `rate` %. */
export function purchaseLineTax(goods: number, rate: number | null | undefined): number {
  const r = Math.max(0, Math.min(100, num(rate)));
  return round2((goods * r) / 100);
}

/** A stored line's charges, taken apart: its own expenses, and its tax. */
export function splitCharges(l: {
  expense_amount?: number | string | null;
  tax_amount?: number | string | null;
}): { expenses: number; tax: number } {
  const all = Math.max(0, num(l.expense_amount));
  const tax = Math.min(Math.max(0, num(l.tax_amount)), all);
  return { expenses: round2(all - tax), tax: round2(tax) };
}

/** A purchase's figures: goods, tax and expenses apart, and all three together. */
export function purchaseTotals(
  lines: { goods: number; expense_amount?: number | string | null; tax_amount?: number | string | null }[],
): { subtotal: number; tax: number; expenses: number; total: number } {
  let subtotal = 0, tax = 0, expenses = 0;
  for (const l of lines) {
    const c = splitCharges(l);
    subtotal += l.goods;
    tax += c.tax;
    expenses += c.expenses;
  }
  subtotal = round2(subtotal); tax = round2(tax); expenses = round2(expenses);
  return { subtotal, tax, expenses, total: round2(subtotal + tax + expenses) };
}

/** The goods value inside a typed line total (goods + tax + the line's expenses). */
export function goodsFromLineTotal(total: number, rate: number | null | undefined, expenses: number | null | undefined): number {
  const r = Math.max(0, Math.min(100, num(rate)));
  return round2((total - num(expenses)) / (1 + r / 100));
}

/**
 * Tax on the WHOLE purchase bill, as a supplier's invoice adds it under the
 * line totals (MAL: "Income Tax : 0.10 %" on the amount after the line taxes).
 * It is worked out on goods + the lines' own tax — the invoice amount — never
 * on the shop's own expenses (transport, loading), which aren't on the bill.
 *
 * ⚠️ Stored by SPREADING it over the lines (`spreadBillTax`): each line's share
 * goes into its `tax_amount` AND `expense_amount`, exactly like line tax, so
 * landed cost, profit, the Tax report and every total count it with no change.
 * The purchase keeps the label, % and amount (`purchases.bill_tax_*`) only to
 * show it as its own line and to refill the form. A line's own tax is always
 * re-worked from its rate (`purchaseLineTax`), so the share never doubles up.
 */
export function billTaxBase(lines: { goods: number; tax: number }[]): number {
  return round2(lines.reduce((a, l) => a + l.goods + l.tax, 0));
}

export function billTaxAmount(base: number, rate: number | null | undefined): number {
  return purchaseLineTax(base, rate);
}

/** Each line's share of `amount`, by its goods + tax; the cents left over go on the last line. */
export function spreadBillTax(lines: { goods: number; tax: number }[], amount: number): number[] {
  const total = num(amount);
  if (total <= 0 || lines.length === 0) return lines.map(() => 0);
  const weights = lines.map((l) => Math.max(0, l.goods + l.tax));
  const sum = weights.reduce((a, w) => a + w, 0);
  const shares = weights.map((w) => (sum > 0 ? round2((total * w) / sum) : round2(total / lines.length)));
  const given = shares.slice(0, -1).reduce((a, s) => a + s, 0);
  shares[shares.length - 1] = round2(total - given);
  return shares;
}
