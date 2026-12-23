/**
 * Sales tax: a % added on top of the bill after its discount. The shop sets the
 * usual rate (Settings → Shop); the counter can change it for one bill.
 * Pure — ⚠️ COPIED verbatim to the desktop.
 */
const round2 = (n: number) => Math.round(n * 100) / 100;

/** A typed % as a rate: blank or nonsense is 0, never above 100. */
export function taxRateOf(raw: string | number | null | undefined): number {
  const n = typeof raw === "number" ? raw : parseFloat(String(raw ?? ""));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

/** The tax on `net` (subtotal less discount) at `rate` %. */
export function salesTax(net: number, rate: number): number {
  return round2((net * rate) / 100);
}

/**
 * The rate a stored bill was charged at. Bills keep the tax in money, not the
 * %, so it is worked back out — preferring the shop's own rate, then the
 * roundest % that gives exactly that tax.
 */
export function billTaxRate(
  bill: { subtotal: number; discount: number; total: number },
  shopRate: number,
): number {
  const net = round2(bill.subtotal - bill.discount);
  // What the customer was really charged on top. `sales.tax` is not used: a
  // bill edited before Dec 2026 kept a tax figure its total no longer held.
  const tax = round2(bill.total - net);
  if (net <= 0 || tax <= 0) return 0;
  if (salesTax(net, shopRate) === tax) return shopRate;
  const raw = (tax / net) * 100;
  for (const step of [1, 10, 100]) {
    const r = Math.round(raw * step) / step;
    if (salesTax(net, r) === tax) return r;
  }
  return taxRateOf(Math.round(raw * 100) / 100);
}
