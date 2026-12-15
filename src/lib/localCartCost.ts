/**
 * The margin button's cost, worked out from the terminal's own store so it's
 * there with no connection. The web asks the server (getCartCostAction); both
 * run the same rule (lib/cart-margin), with the P&L's average for anything that
 * was never bought through a purchase.
 */
import { getAll } from "@/lib/localDb";
import { cartCost, type CartCost, type MarginLine } from "@/lib/cart-margin";
import { averageCostsWithRecipes } from "@/lib/pnl";
import type { PosCostBasis } from "@/lib/pos-cost";
import { productionCostLinesOf, typedCostLinesOf } from "@/lib/production";
import { bookFromRows } from "@/lib/recipe";

/* eslint-disable @typescript-eslint/no-explicit-any -- rows as the sync stores them */
export async function localCartCost(shopId: string, lines: MarginLine[], basis: PosCostBasis): Promise<CartCost> {
  const [items, purchases, products, runs, recipeLines] = await Promise.all([
    getAll<any>("purchase_items", shopId),
    getAll<any>("purchases", shopId),
    getAll<any>("products", shopId),
    getAll<any>("production_runs", shopId),
    getAll<any>("product_recipe_lines", shopId),
  ]);
  // A line carries no date of its own: the purchase's is the one that counts.
  const dateOf = new Map<string, string>(purchases.map((p) => [p.id, p.created_at]));
  const bought = items
    .filter((l) => dateOf.has(l.purchase_id))
    .map((l) => ({ ...l, product_id: l.product_id ?? null, variant_id: l.variant_id ?? null, at: dateOf.get(l.purchase_id)! }));
  const average = averageCostsWithRecipes(
    [...items, ...productionCostLinesOf(runs), ...typedCostLinesOf(products)],
    bookFromRows(products, recipeLines),
  );
  return cartCost(lines, bought, basis, average);
}
