/**
 * What the till needs when a customer goes on the bill: their own prices, their
 * credit limit, what they owe and what they last paid. Worked out from the
 * terminal's own store, so it is there with no connection; the web asks the
 * server (getCustomerPricingAction). The rules are lib/price-levels.
 */
import { getAll } from "@/lib/localDb";
import { derivePaidAmount } from "@/lib/ledger";
import { priceLevelOf, type CustomerPricing } from "@/lib/price-levels";

/* eslint-disable @typescript-eslint/no-explicit-any -- rows as the sync stores them */
export interface PricingRows { suppliers: any[]; customer_prices: any[]; sales: any[]; sale_items: any[]; debts: any[]; debt_payments: any[] }

/** Pure, so the rules can be tested without a store. */
export function pricingFromRows(customerId: string, r: PricingRows): CustomerPricing | null {
  const c = r.suppliers.find((s) => s.id === customerId);
  if (!c) return null;

  const bills = new Map<string, string>();
  for (const s of r.sales) if (s.customer_id === customerId) bills.set(s.id, s.created_at);
  const last: CustomerPricing["last"] = {};
  for (const i of r.sale_items) {
    const at = bills.get(i.sale_id);
    if (!at || !i.product_id || !(Number(i.quantity) > 0)) continue;
    const key = i.variant_id ?? i.product_id;
    const seen = last[key];
    if (!seen || new Date(at).getTime() > new Date(seen.at).getTime()) last[key] = { price: Number(i.unit_price), at };
  }

  // ⚠️ Paid is worked out from the entries: the stored figure is the server's
  // and lags a payment taken here (lib/ledger).
  const payments = new Map<string, any[]>();
  for (const p of r.debt_payments) payments.set(p.debt_id, [...(payments.get(p.debt_id) ?? []), p]);
  let balance = 0;
  for (const d of r.debts) {
    if (d.party_id !== customerId) continue;
    const left = Math.max(0, Number(d.amount) - derivePaidAmount(payments.get(d.id) ?? []));
    balance += d.direction === "owed_to_me" ? left : -left;
  }

  return {
    customer_id: customerId,
    level: priceLevelOf(c.price_level),
    credit_limit: c.credit_limit === null || c.credit_limit === undefined ? null : Number(c.credit_limit),
    balance: Math.round(balance * 100) / 100,
    prices: r.customer_prices.filter((p) => p.party_id === customerId).map((p) => ({ product_id: p.product_id, variant_id: p.variant_id ?? null, price: Number(p.price) })),
    last,
  };
}

export async function localCustomerPricing(shopId: string, customerId: string): Promise<CustomerPricing | null> {
  const [suppliers, customer_prices, sales, sale_items, debts, debt_payments] = await Promise.all([
    getAll<any>("suppliers", shopId), getAll<any>("customer_prices", shopId), getAll<any>("sales", shopId),
    getAll<any>("sale_items", shopId), getAll<any>("debts", shopId), getAll<any>("debt_payments", shopId),
  ]);
  return pricingFromRows(customerId, { suppliers, customer_prices, sales, sale_items, debts, debt_payments });
}
