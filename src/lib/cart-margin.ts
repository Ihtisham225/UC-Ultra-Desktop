/**
 * What the goods on a bill cost, for the margin button at the till.
 *
 * Each item's cost is the purchase cost the shop chose for the till (Settings →
 * Shop → latest / average / first, lib/pos-cost), looked up for the variant
 * first and then the product. Something never bought that way — batch-made, or
 * made to order from a recipe — takes `fallback`, its average cost by the
 * profit report's own rule.
 *
 * Pure — ⚠️ COPIED verbatim to the desktop, whose till works offline.
 */
import { posCosts, type PosCostBasis, type PosCostLine } from "./pos-cost";
import { usedItemsOf } from "./used-items";

export interface MarginLine {
  product_id: string | null;
  variant_id: string | null;
  /** In the product's own (base) unit, less anything handed back. */
  quantity: number;
  /** A service with no cost is simply all margin — nothing to warn about. */
  is_service?: boolean;
  /** A procedure: what one of it uses (lib/used-items) — its cost is theirs. */
  used_items?: unknown;
}

export interface CartCost {
  cost: number;
  /** Lines whose cost isn't known: counted as 0, so the margin reads too high. */
  uncosted: number;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function cartCost(
  cart: MarginLine[],
  purchases: (PosCostLine & { variant_id?: string | null })[],
  basis: PosCostBasis,
  fallback: Map<string, number> = new Map(),
): CartCost {
  // Unrounded: a gram of something at 0.004 must not cost nothing.
  const byVariant = posCosts(purchases.filter((p) => p.variant_id).map((p) => ({ ...p, product_id: p.variant_id! })), basis, false);
  const byProduct = posCosts(purchases, basis, false);
  let cost = 0, uncosted = 0;
  const lines = cart.flatMap((l): MarginLine[] => {
    const used = usedItemsOf(l.used_items);
    return used
      ? used.map((u) => ({ product_id: u.product_id, variant_id: null, quantity: u.quantity * l.quantity }))
      : [l];
  });
  for (const l of lines) {
    if (!(l.quantity > 0)) continue;
    const unit =
      (l.variant_id ? byVariant.get(l.variant_id) : undefined) ??
      (l.product_id ? byProduct.get(l.product_id) : undefined) ??
      (l.variant_id ? fallback.get(l.variant_id) : undefined) ??
      (l.product_id ? fallback.get(l.product_id) : undefined);
    if (unit === undefined) {
      if (!l.is_service) uncosted++;
      continue;
    }
    cost += l.quantity * unit;
  }
  return { cost: r2(cost), uncosted };
}

/** Total less cost. Tax is left out of it: it's collected for the government, not earned. */
export function cartMargin(total: number, tax: number, cost: number): { margin: number; percent: number | null } {
  const net = r2(total - tax);
  const margin = r2(net - cost);
  return { margin, percent: net > 0 ? Math.round((margin / net) * 1000) / 10 : null };
}
