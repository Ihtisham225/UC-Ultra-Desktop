/** Every store of one owner side by side. ⚠️ COPIED verbatim to the desktop. */
export interface BranchFigures {
  id: string; name: string; currency: string; is_current: boolean;
  /** A workshop or hospital keeps its figures in its own reports. */
  own_reports: boolean;
  /** Null = locked (the owner's private figures, or that store's locked reports). */
  bills: number | null; sales: number | null; gross_profit: number | null; expenses: number | null;
  to_receive: number | null; to_pay: number | null; money: number | null; stock_value: number | null;
  low_stock: number;
}
export interface BranchesApi {
  load: (fromISO: string, toISO: string, fromDay: string, toDay: string) => Promise<BranchFigures[]>;
  openStore: (id: string) => Promise<void> | void;
}
export type BranchMoneyKey = "sales" | "gross_profit" | "expenses" | "to_receive" | "to_pay" | "money" | "stock_value";
/** The total of one figure over stores of one currency; null when any part is locked. */
export function branchTotal(rows: BranchFigures[], key: BranchMoneyKey): number | null {
  let sum = 0;
  for (const r of rows) { const v = r[key]; if (v === null) return null; sum += v; }
  return Math.round(sum * 100) / 100;
}
