/**
 * Which expenses come off profit. Each expense category says so itself
 * (`expense_categories.in_profit_loss`, Expenses → Categories): a shop's own
 * drawings or a deposit are money spent, but not a cost of trading.
 *
 * An expense with no category always counts. ⚠️ Every place that works out a
 * PROFIT must use this; places that show SPENDING (the Expenses page and
 * report, the dashboard's tile, money accounts) must not.
 *
 * Pure. ⚠️ COPIED to the desktop — change both.
 */

/** Prisma `where` part for the expenses that come off profit. */
export const COUNTED_IN_PROFIT = {
  OR: [{ categoryId: null }, { category: { inProfitLoss: true } }],
};

type CategoryFlag = { id: string; in_profit_loss?: boolean };

/** Rows split into what comes off profit and the total that doesn't. */
export function splitByProfit<T extends { amount: number | string; category_id?: string | null }>(
  rows: T[],
  categories: CategoryFlag[],
): { counted: T[]; leftOut: number } {
  const out = new Set(categories.filter((c) => c.in_profit_loss === false).map((c) => c.id));
  const counted: T[] = [];
  let leftOut = 0;
  for (const r of rows) {
    if (r.category_id && out.has(r.category_id)) leftOut += Number(r.amount) || 0;
    else counted.push(r);
  }
  return { counted, leftOut: Math.round(leftOut * 100) / 100 };
}
