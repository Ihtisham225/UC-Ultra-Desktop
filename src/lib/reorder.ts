/**
 * What to order: how fast each thing goes out, against what is left and what
 * is already on order. Pure. ⚠️ COPIED verbatim to the desktop.
 */
export interface ReorderInput {
  /** Stock units that went out in the window (sales, recipes, batches; returns taken off). */
  used: number;
  /** Days the figure covers: the window, or fewer for a product added since. */
  days: number;
  stock: number;
  on_order: number;
  /** The low-stock level: never suggest ending below it. */
  low: number;
}

/** How many to order so the shelf lasts `cover` days. 0 = enough already. */
export function suggestedQty(i: ReorderInput, cover: number): number {
  const perDay = Math.max(0, i.used) / Math.max(1, i.days);
  const want = Math.max(perDay * cover, i.low);
  // Stock below zero is goods that came before their bill, not goods to buy again.
  const need = want - Math.max(0, i.stock) - i.on_order;
  return need <= 0.0001 ? 0 : Math.ceil(need - 0.0001);
}

/** Days until it runs out at this speed; null = it isn't selling. */
export function daysLeft(i: Pick<ReorderInput, "used" | "days" | "stock">): number | null {
  const perDay = Math.max(0, i.used) / Math.max(1, i.days);
  return perDay > 0 ? Math.max(0, Math.floor(i.stock / perDay)) : null;
}

export interface ReorderRow extends ReorderInput {
  key: string; product_id: string; variant_id: string | null; name: string; unit: string | null;
  /** Who it was last bought from, and for how much. */
  supplier_id: string | null; supplier_name: string | null; unit_cost: number;
}
