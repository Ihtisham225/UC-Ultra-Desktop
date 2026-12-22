/**
 * What "Record a sale" (components/ManualSaleDialog) offers and works out.
 * Pure, and COPIED verbatim to the desktop, where it is tested.
 */

export interface ManualSaleVariant {
  id: string;
  name: string;
  price_override: number | null;
  barcode?: string | null;
}

export interface ManualSaleProduct {
  id: string;
  name: string;
  price: number;
  barcode?: string | null;
  variants?: ManualSaleVariant[] | null;
}

/** One thing that can go on the sale: a plain product, or ONE size of a product that has sizes. */
export interface SaleChoice {
  key: string;
  product_id: string;
  variant_id: string | null;
  name: string;
  price: number;
  barcode: string | null;
}

/**
 * ⚠️ A product with sizes is only ever offered as its sizes, like the till.
 * Sold without one, the stock comes off the product and no size goes down.
 */
export function saleChoices(products: ManualSaleProduct[]): SaleChoice[] {
  return products.flatMap((p): SaleChoice[] => {
    const variants = p.variants ?? [];
    if (variants.length === 0) {
      return [{ key: p.id, product_id: p.id, variant_id: null, name: p.name, price: Number(p.price) || 0, barcode: p.barcode ?? null }];
    }
    return variants.map((v) => ({
      key: v.id,
      product_id: p.id,
      variant_id: v.id,
      name: `${p.name} — ${v.name}`,
      price: Number(v.price_override ?? p.price) || 0,
      barcode: v.barcode ?? null,
    }));
  });
}

/** Every word typed must be in the name, in any order ("zic 4" finds "ZIC X5 — 4 LTR"); or part of the barcode. */
export function searchChoices(choices: SaleChoice[], query: string, limit = 30): SaleChoice[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  return choices
    .filter((c) => {
      const name = c.name.toLowerCase();
      return words.every((w) => name.includes(w)) || (c.barcode ?? "").toLowerCase().includes(q);
    })
    .slice(0, limit);
}

export type DiscountType = "amount" | "percent";

/** The bill discount as money: never below zero, never more than the goods. */
export function billDiscount(subtotal: number, type: DiscountType, typed: string): number {
  const n = parseFloat(typed) || 0;
  const raw = type === "percent" ? (subtotal * n) / 100 : n;
  return Math.round(Math.max(0, Math.min(raw, subtotal)) * 100) / 100;
}
