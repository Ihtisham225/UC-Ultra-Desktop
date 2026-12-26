/**
 * What ONE bill earned — beside each bill on the Sales page and in Reports →
 * Sales. The P&L's own rules (lib/pnl), for a single bill:
 *
 *   total − tax − refunds on it − (cost of what was sold − cost of what came back)
 *
 * with cost = the average landed cost, so the bills of a period add up to its
 * gross profit (apart from a return taken in another period, which the P&L
 * counts on the day it was taken and this counts on its bill).
 *
 * Pure — ⚠️ COPIED verbatim to the desktop (pinned by its
 * src/test/bill-profit.test.ts), which feeds it the offline store.
 */

import { usedItemsCost, usedItemsOf } from "./used-items";

type Num = number | string | null | undefined;

export interface ProfitLine {
  product_id?: string | null;
  variant_id?: string | null;
  quantity: Num;
  /** A procedure's line: what one of it used (lib/used-items). */
  used_items?: unknown;
}

export interface ProfitBill {
  total: Num;
  tax: Num;
  items: ProfitLine[];
  /** Refunds given on this bill, and what came back. */
  returns?: { total_refund: Num; items: ProfitLine[] }[];
}

export interface BillProfit {
  profit: number;
  /** Share of what the bill earned after tax and refunds, in %; null when that is nothing. */
  percent: number | null;
  /** Lines never bought through the app: their cost counts as 0, so the profit reads too high. */
  uncosted: number;
}

const n = (v: Num) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const r2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** A line's average cost per stock unit; undefined when it was never bought. */
export function lineUnitCost(l: ProfitLine, costs: ReadonlyMap<string, number>): number | undefined {
  // The P&L's key: the variant when the line has one, else the product.
  const key = l.variant_id ?? l.product_id ?? null;
  return key ? costs.get(key) : undefined;
}

export function billProfit(
  bill: ProfitBill,
  costs: ReadonlyMap<string, number>,
  /** Services (labour, lab tests) cost nothing by design — never "uncosted". */
  serviceIds?: ReadonlySet<string>,
): BillProfit {
  let cost = 0, uncosted = 0;
  const procedures = new Set<string>();
  for (const l of bill.items) {
    const used = usedItemsOf(l.used_items);
    if (used) {
      if (l.product_id) procedures.add(l.product_id);
      const c = usedItemsCost(used, costs);
      if (!c.known) uncosted++;
      cost += n(l.quantity) * c.cost;
      continue;
    }
    const unit = lineUnitCost(l, costs);
    if (unit === undefined) {
      if (!(l.product_id && serviceIds?.has(l.product_id))) uncosted++;
      continue;
    }
    cost += n(l.quantity) * unit;
  }
  let refunded = 0;
  for (const r of bill.returns ?? []) {
    refunded += n(r.total_refund);
    // A refunded procedure's items are used up, as in the P&L.
    for (const l of r.items) if (!(l.product_id && procedures.has(l.product_id))) cost -= n(l.quantity) * (lineUnitCost(l, costs) ?? 0);
  }
  const net = n(bill.total) - n(bill.tax) - refunded;
  const profit = r2(net - cost);
  return { profit, percent: net > 0.005 ? Math.round((profit / net) * 1000) / 10 : null, uncosted };
}
