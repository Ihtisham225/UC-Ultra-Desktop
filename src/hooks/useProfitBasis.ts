import { useMemo } from "react";
import { useLocalStore } from "@/hooks/useLocalStore";
import { averageCostsWithRecipes } from "@/lib/pnl";
import { productionCostLinesOf, typedCostLinesOf } from "@/lib/production";
import { bookFromRows } from "@/lib/recipe";
import type { ProfitBill, ProfitLine } from "@/lib/bill-profit";

/* eslint-disable @typescript-eslint/no-explicit-any -- rows as the sync stores them */

export interface ProfitBasis {
  costs: Map<string, number>;
  serviceIds: Set<string>;
  /** Refunds given on each bill, by the bill's id. */
  returns: Map<string, NonNullable<ProfitBill["returns"]>>;
}

/**
 * What lib/bill-profit needs to show each bill's profit, from the terminal's
 * own store so it's there with no connection: average landed costs (the P&L's
 * basis) and the returns on each bill. Null until everything has loaded — a
 * half-loaded store would show every item as having no cost.
 */
export function useProfitBasis(shopId: string | undefined): ProfitBasis | null {
  const bought = useLocalStore<any>("purchase_items", shopId);
  const products = useLocalStore<any>("products", shopId);
  const runs = useLocalStore<any>("production_runs", shopId);
  const recipeLines = useLocalStore<any>("product_recipe_lines", shopId);
  const returns = useLocalStore<any>("sale_returns", shopId);
  const returnItems = useLocalStore<any>("sale_return_items", shopId);
  const loading = [bought, products, runs, recipeLines, returns, returnItems].some((t) => t.loading);

  const costs = useMemo(
    () => averageCostsWithRecipes(
      [...bought.data, ...productionCostLinesOf(runs.data), ...typedCostLinesOf(products.data)],
      bookFromRows(products.data, recipeLines.data),
    ),
    [bought.data, runs.data, products.data, recipeLines.data],
  );
  const serviceIds = useMemo(
    () => new Set<string>(products.data.filter((p) => p.is_service).map((p) => p.id)),
    [products.data],
  );
  const bySale = useMemo(() => {
    const lines = new Map<string, ProfitLine[]>();
    for (const i of returnItems.data) lines.set(i.return_id, [...(lines.get(i.return_id) ?? []), i]);
    const map: ProfitBasis["returns"] = new Map();
    for (const r of returns.data) {
      if (!r.sale_id) continue;
      map.set(r.sale_id, [...(map.get(r.sale_id) ?? []), { total_refund: r.total_refund, items: lines.get(r.id) ?? [] }]);
    }
    return map;
  }, [returns.data, returnItems.data]);

  return useMemo(() => (loading ? null : { costs, serviceIds, returns: bySale }), [loading, costs, serviceIds, bySale]);
}
