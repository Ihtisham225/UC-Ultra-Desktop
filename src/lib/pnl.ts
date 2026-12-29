/**
 * Profit & loss — the ONE way every screen works out sales, gross profit and
 * net profit: Reports → Profit & Loss, Analytics and the dashboard's
 * gross-profit tile, on the web and (COPIED VERBATIM as `src/lib/pnl.ts`) on
 * the desktop. Each screen used to do its own sums and they disagreed — the
 * P&L said 61,110 net profit while Analytics said 565,370, because Analytics
 * forgot the cost of the goods. Change both copies together.
 *
 * The statement, top to bottom:
 *
 *   Sales before discounts   Σ bill subtotals (price × qty)
 * − Discounts given          what was knocked off the bills
 * = Total billed             Σ bill totals — what customers were charged, incl. tax
 * − Tax collected            owed to the government, not the shop's money
 * − Returns refunded         money given back for goods returned in the period
 * = NET SALES                what the shop really earned from selling
 * − Cost of goods sold       what the goods sold cost to buy (average landed
 *                            cost × qty), less the cost of goods returned
 * = GROSS PROFIT             profit on the goods alone
 * − Expenses, salaries, asset depreciation (± gain/loss on assets sold),
 *   stock used in the shop and stock wasted (cafe write-offs, at cost)
 * = NET PROFIT               what is left after running the shop
 *
 * Pure: no React, no server, no dates — the caller passes rows already
 * narrowed to the period (purchase items are ALL of them: the average cost is
 * worked out over every purchase ever made of a product).
 */

import { businessWords } from "./business-word";
import { expandMadeToOrder, soldFromIngredients, type RecipeBook } from "./recipe";
import { storedLineGoods } from "./purchase-line";
import { usedItemsCost, usedItemsOf } from "./used-items";

type Num = number | string | null | undefined;
const n = (v: Num) => {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
};
const r2 = (x: number) => Math.round(x * 100) / 100;

interface Line {
  product_id?: string | null; variant_id?: string | null; quantity: Num; line_total?: Num;
  /** A procedure's line: what one of it used (lib/used-items). Costed from this, not from today's list. */
  used_items?: unknown;
}

export interface PnlInput {
  sales: { subtotal: Num; tax: Num; total: Num; items: Line[] }[];
  /** Returns taken in the period, with what came back. */
  returns: { total_refund: Num; items: Line[] }[];
  /** EVERY purchase line of the shop — the average cost is over all of them. */
  /** line_total, when given, is the goods cost (a typed bill total); see storedLineGoods. */
  purchaseItems: (Line & { unit_cost: Num; expense_amount?: Num })[];
  expenses: number;
  expensesByCategory?: { name: string; total: number }[];
  /** Spent under categories the shop keeps out of profit (lib/expense-profit). Shown, never subtracted. */
  expensesLeftOut?: number;
  payroll?: number;
  depreciation?: number;
  /** Gain (or, below zero, loss) on fixed assets sold or written off. */
  assetGain?: number;
  /** Stock taken for the shop's own use in the period (cups, bags, cleaning), at cost. */
  shopUse?: number;
  /** Stock wasted in the period (spilt, expired, burnt), at cost. */
  wastage?: number;
  /**
   * Raw materials whose quantity isn't tracked (a cafe's salt, spices, tissue):
   * there's no stock for them to be "used" from, so what was paid for them in
   * the period is its cost (lib/raw-materials untrackedMaterialsCost).
   */
  rawMaterials?: number;
  /** Services (lab tests, labour) cost nothing by design — never "uncosted". */
  serviceIds?: ReadonlySet<string>;
  /**
   * Cafe recipes. A made-to-order item (chai, fried samosa) is never bought,
   * so it is costed from its ingredients' average cost instead. Batch-made
   * items need nothing here: their production runs arrive as cost lines in
   * `purchaseItems`, exactly like a purchase.
   */
  recipes?: RecipeBook;
}

export interface Pnl {
  salesBeforeDiscount: number;
  discounts: number;
  billed: number;
  tax: number;
  returns: number;
  netSales: number;
  /** Cost of what was sold… */
  cogsSold: number;
  /** …less the cost of what came back on returns. */
  cogsReturned: number;
  cogs: number;
  grossProfit: number;
  /** Gross profit as a share of net sales, in %. */
  margin: number;
  expenses: number;
  expensesByCategory: { name: string; total: number }[];
  /** Spent, but kept out of profit by its category. In no total here. */
  expensesLeftOut: number;
  payroll: number;
  depreciation: number;
  assetGain: number;
  shopUse: number;
  wastage: number;
  rawMaterials: number;
  /** Expenses + salaries + depreciation + stock used in the shop + wastage + untracked raw materials. */
  overheads: number;
  netProfit: number;
  /** Lines sold whose product was never bought through the app: their cost
   *  counts as 0, so gross profit reads HIGH by up to this much in sales. */
  uncosted: { lines: number; salesValue: number };
  /** Goods that came back whose product has no purchase cost: the whole refund
   *  is taken off but the goods return at 0, so gross profit reads LOW. */
  uncostedReturns: { lines: number; value: number };
  billCount: number;
}

const keyOf = (l: Line) => l.variant_id ?? l.product_id ?? null;

/** Average landed cost per product/variant: (qty × price + purchase charges) / qty. */
export function averageCosts(purchaseItems: PnlInput["purchaseItems"]): Map<string, number> {
  const totals = new Map<string, { qty: number; cost: number }>();
  for (const p of purchaseItems) {
    const k = keyOf(p);
    if (!k) continue;
    const t = totals.get(k) ?? { qty: 0, cost: 0 };
    t.qty += n(p.quantity);
    t.cost += storedLineGoods(p) + n(p.expense_amount);
    totals.set(k, t);
  }
  const avg = new Map<string, number>();
  totals.forEach((t, k) => avg.set(k, t.qty > 0 ? t.cost / t.qty : 0));
  return avg;
}

/**
 * Average cost per product, plus a cost for every made-to-order item from its
 * recipe (ingredients at their own average cost; one made to order inside
 * another is expanded). An item whose ingredients were never bought stays
 * uncosted rather than counting as free.
 */
export function averageCostsWithRecipes(purchaseItems: PnlInput["purchaseItems"], book?: RecipeBook): Map<string, number> {
  const avg = averageCosts(purchaseItems);
  if (!book) return avg;
  for (const [id, r] of book.recipes) {
    if (!soldFromIngredients(r.mode) || avg.has(id)) continue;
    // Expanded for a hundred and divided back, so a pinch isn't rounded away.
    const e = expandMadeToOrder(book, id, 100);
    if (!e) continue;
    let cost = 0, known = 0;
    for (const u of e.uses) {
      const c = avg.get(u.ingredient_id);
      if (c === undefined) continue;
      cost += u.quantity * c;
      known++;
    }
    if (known > 0) avg.set(id, cost / 100);
  }
  return avg;
}

export function computePnl(input: PnlInput): Pnl {
  const avg = averageCostsWithRecipes(input.purchaseItems, input.recipes);
  let salesBeforeDiscount = 0, billed = 0, tax = 0, cogsSold = 0;
  const uncosted = { lines: 0, salesValue: 0 };
  for (const s of input.sales) {
    salesBeforeDiscount += n(s.subtotal);
    billed += n(s.total);
    tax += n(s.tax);
    for (const it of s.items) {
      const used = usedItemsOf(it.used_items);
      if (used) {
        const c = usedItemsCost(used, avg);
        cogsSold += n(it.quantity) * c.cost;
        if (!c.known) {
          uncosted.lines += 1;
          uncosted.salesValue += n(it.line_total);
        }
        continue;
      }
      const k = keyOf(it);
      const unit = k ? avg.get(k) : undefined;
      if (unit === undefined) {
        if (it.product_id && input.serviceIds?.has(it.product_id)) continue;
        uncosted.lines += 1;
        uncosted.salesValue += n(it.line_total);
        continue;
      }
      cogsSold += n(it.quantity) * unit;
    }
  }
  // total = subtotal − discount + tax, so the discount is what's left over.
  const discounts = Math.max(salesBeforeDiscount + tax - billed, 0);

  let returns = 0, cogsReturned = 0;
  const uncostedReturns = { lines: 0, value: 0 };
  for (const r of input.returns) {
    returns += n(r.total_refund);
    for (const it of r.items) {
      // A refunded procedure's items are used up: the money goes back, they don't.
      if (it.product_id && input.serviceIds?.has(it.product_id) && input.recipes?.recipes.has(it.product_id)) continue;
      const k = keyOf(it);
      const unit = k ? avg.get(k) : undefined;
      if (unit === undefined) {
        if (it.product_id && input.serviceIds?.has(it.product_id)) continue;
        uncostedReturns.lines += 1;
        uncostedReturns.value += n(it.line_total);
        continue;
      }
      cogsReturned += n(it.quantity) * unit;
    }
  }

  const netSales = billed - tax - returns;
  const cogs = cogsSold - cogsReturned;
  const grossProfit = netSales - cogs;
  const payroll = input.payroll ?? 0;
  const depreciation = input.depreciation ?? 0;
  const assetGain = input.assetGain ?? 0;
  const shopUse = input.shopUse ?? 0;
  const wastage = input.wastage ?? 0;
  const rawMaterials = input.rawMaterials ?? 0;
  const overheads = input.expenses + payroll + depreciation + shopUse + wastage + rawMaterials;
  return {
    salesBeforeDiscount: r2(salesBeforeDiscount),
    discounts: r2(discounts),
    billed: r2(billed),
    tax: r2(tax),
    returns: r2(returns),
    netSales: r2(netSales),
    cogsSold: r2(cogsSold),
    cogsReturned: r2(cogsReturned),
    cogs: r2(cogs),
    grossProfit: r2(grossProfit),
    margin: netSales > 0 ? Math.round((grossProfit / netSales) * 1000) / 10 : 0,
    expenses: r2(input.expenses),
    expensesByCategory: input.expensesByCategory ?? [],
    expensesLeftOut: r2(input.expensesLeftOut ?? 0),
    payroll: r2(payroll),
    depreciation: r2(depreciation),
    assetGain: r2(assetGain),
    shopUse: r2(shopUse),
    wastage: r2(wastage),
    rawMaterials: r2(rawMaterials),
    overheads: r2(overheads),
    netProfit: r2(grossProfit - overheads + assetGain),
    uncosted: { lines: uncosted.lines, salesValue: r2(uncosted.salesValue) },
    uncostedReturns: { lines: uncostedReturns.lines, value: r2(uncostedReturns.value) },
    billCount: input.sales.length,
  };
}

/** The P&L as statement lines, top to bottom — for the table, CSV and print. */
export function pnlStatement(p: Pnl): { label: string; value: number; strong?: boolean; note?: string; memo?: boolean }[] {
  return [
    { label: "Sales before discounts", value: p.salesBeforeDiscount },
    ...(p.discounts ? [{ label: "Discounts given", value: -p.discounts }] : []),
    { label: "Total billed (incl. tax)", value: p.billed },
    ...(p.tax ? [{ label: "Tax collected", value: -p.tax }] : []),
    ...(p.returns ? [{ label: "Returns refunded", value: -p.returns }] : []),
    { label: "Net sales", value: p.netSales, strong: true },
    { label: "Cost of goods sold", value: -p.cogsSold },
    ...(p.cogsReturned ? [{ label: "Cost of goods returned", value: p.cogsReturned }] : []),
    { label: "Gross profit", value: p.grossProfit, strong: true },
    ...p.expensesByCategory.map((c) => ({ label: `Expense — ${c.name}`, value: -c.total })),
    { label: "Total expenses", value: -p.expenses },
    ...(p.payroll ? [{ label: "Salaries & wages", value: -p.payroll }] : []),
    ...(p.depreciation ? [{ label: "Assets (depreciation & deducted in full)", value: -p.depreciation }] : []),
    ...(p.shopUse ? [{ label: `Stock used in the ${businessWords().one}`, value: -p.shopUse }] : []),
    ...(p.wastage ? [{ label: "Wastage", value: -p.wastage }] : []),
    ...(p.rawMaterials ? [{ label: "Raw materials (not tracked)", value: -p.rawMaterials }] : []),
    ...(p.assetGain ? [{ label: p.assetGain > 0 ? "Gain on assets sold" : "Loss on assets sold / written off", value: p.assetGain }] : []),
    { label: "Net profit", value: p.netProfit, strong: true },
    // Below the line on purpose: money spent, but not taken off the profit above.
    ...(p.expensesLeftOut ? [{ label: "Expenses not counted in profit", value: p.expensesLeftOut, memo: true }] : []),
  ];
}
