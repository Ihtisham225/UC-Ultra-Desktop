import { rpc } from "./apiClient";

export interface ExpenseCategoryRow { id: string; name: string; color?: string; is_archived?: boolean; in_profit_loss?: boolean }

const key = (shopId: string) => `ucu.expenseCategories.${shopId}`;

/**
 * The shop's expense categories. They live on the server and aren't synced, so
 * the last list is kept here: without it, a P&L opened offline would subtract
 * the categories the shop keeps out of profit (lib/expense-profit).
 */
export async function loadExpenseCategories(shopId: string): Promise<ExpenseCategoryRow[]> {
  try {
    const rows = (await rpc<ExpenseCategoryRow[]>("listExpenseCategoriesAction")) ?? [];
    localStorage.setItem(key(shopId), JSON.stringify(rows));
    return rows;
  } catch {
    try {
      const saved = JSON.parse(localStorage.getItem(key(shopId)) ?? "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }
}
