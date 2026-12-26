/**
 * What a procedure billed at the till used: botox units, gloves, a syringe.
 *
 * Kept on the bill line itself (`sale_items.used_items`), for ONE of the
 * procedure and in each item's own stock unit. The till starts it from the
 * procedure's list and staff change it for the patient in front of them, so the
 * line — not today's list — says what left the shelf and what it cost.
 *
 * Pure — COPIED verbatim to the desktop, pinned there by
 * src/test/used-items.test.ts: an offline till works out the same uses.
 */
import { expandMadeToOrder, soldFromIngredients, type RecipeBook, type RecipeUse } from "./recipe";

export interface UsedItem {
  product_id: string;
  quantity: number;
}

/** A used item as the till shows it: named, with what's on the shelf. */
export interface TillUse extends UsedItem {
  name: string;
  unit: string | null;
  stock: number;
}

const r3 = (x: number) => Math.round((x + Number.EPSILON) * 1000) / 1000;

/**
 * A stored or sent list, cleaned: one entry per product, nothing at zero or
 * below. Null when there is no list at all — an EMPTY list is an answer
 * ("nothing was used") and must not read as "use the procedure's own".
 */
export function usedItemsOf(raw: unknown): UsedItem[] | null {
  let v = raw;
  // A terminal's row can arrive with the json still as text.
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return null; }
  }
  if (!Array.isArray(v)) return null;
  const totals = new Map<string, number>();
  for (const x of v) {
    const id = (x as UsedItem | null)?.product_id;
    const q = Number((x as UsedItem | null)?.quantity);
    if (typeof id !== "string" || !id || !Number.isFinite(q) || !(q > 0)) continue;
    totals.set(id, (totals.get(id) ?? 0) + q);
  }
  return [...totals].map(([product_id, quantity]) => ({ product_id, quantity: r3(quantity) }));
}

/** What the procedure's own list says one of it uses. */
export function defaultUsedItems(book: RecipeBook, productId: string): UsedItem[] {
  return (expandMadeToOrder(book, productId, 1)?.uses ?? [])
    .filter((u) => u.quantity > 0)
    .map((u) => ({ product_id: u.ingredient_id, quantity: u.quantity }));
}

/**
 * What `quantity` of a line takes off the shelf: its own list when it has one,
 * else the product's recipe. Null when the product isn't sold from its
 * ingredients at all, and the caller moves its own stock.
 */
export function lineUses(book: RecipeBook, productId: string, quantity: number, used?: UsedItem[] | null): RecipeUse[] | null {
  if (used) return used.map((u) => ({ ingredient_id: u.product_id, quantity: r3(u.quantity * quantity) }));
  if (!soldFromIngredients(book.recipes.get(productId)?.mode)) return null;
  return expandMadeToOrder(book, productId, quantity)?.uses ?? null;
}

/** Cost of what ONE used, at average cost; `known` false when no item on it was ever bought. */
export function usedItemsCost(used: UsedItem[], costs: ReadonlyMap<string, number>): { cost: number; known: boolean } {
  let cost = 0, known = used.length === 0;
  for (const u of used) {
    const c = costs.get(u.product_id);
    if (c === undefined) continue;
    known = true;
    cost += c * u.quantity;
  }
  return { cost, known };
}

/** Items the bill needs more of than the shelf holds, over every line. */
export function shortItems(uses: RecipeUse[], stockOf: (id: string) => number): { product_id: string; need: number; have: number }[] {
  const need = new Map<string, number>();
  for (const u of uses) need.set(u.ingredient_id, (need.get(u.ingredient_id) ?? 0) + u.quantity);
  return [...need]
    .map(([product_id, q]) => ({ product_id, need: r3(q), have: stockOf(product_id) }))
    .filter((x) => x.need > x.have + 1e-9);
}
