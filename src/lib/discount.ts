// COPIED verbatim to the desktop (src/lib/discount.ts) — keep in step.

/**
 * Discounted prices (Settings → Shop → "Discounted prices").
 *
 * A product keeps its normal `price` and may carry a `discounted_price`. While
 * the shop has the switch on, the till sells at the discounted price and the
 * bill line remembers the original (`sale_items.list_price`) so the slip can
 * print it struck through with the % off. Switching the shop off puts every
 * product back on its normal price — nothing is rewritten.
 *
 * Variants: one with no price of its own sells at the product's discounted
 * price; one with its own price gets the same % off, so "50% off" means 50%
 * off every size.
 */

const round2 = (n: number) => Math.round(n * 100) / 100;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** A discounted price that actually is one: at least 0 and below the price. */
export function validDiscounted(price: unknown, discounted: unknown): number | null {
  const p = num(price);
  const d = num(discounted);
  if (p == null || d == null || p <= 0 || d < 0 || d >= p) return null;
  return round2(d);
}

/**
 * The % off, to one decimal place and only when it rounds to something
 * (8000 → 4000 = 50; 300 → 199 = 33.7). null when there is no discount.
 */
export function offPercent(original: unknown, now: unknown): number | null {
  const o = num(original);
  const n = num(now);
  if (o == null || n == null || o <= 0 || n >= o) return null;
  const pct = Math.round(((o - n) / o) * 1000) / 10;
  return pct > 0 ? pct : null;
}

/** "50% OFF" / "33.7% OFF". */
export function offLabel(pct: number | null, upper = true): string {
  if (pct == null) return "";
  const s = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
  return `${s}% ${upper ? "OFF" : "off"}`;
}

export interface SellingPrice {
  /** What the till charges. */
  price: number;
  /** The normal price when a discount is in force; null otherwise. */
  list_price: number | null;
}

/** What a product sells at, and what it would have, while the shop's switch is `enabled`. */
export function productSellingPrice(enabled: boolean, price: unknown, discounted: unknown): SellingPrice {
  const p = num(price) ?? 0;
  const d = enabled ? validDiscounted(p, discounted) : null;
  return d == null ? { price: p, list_price: null } : { price: d, list_price: p };
}

/**
 * A variant's selling price. `override` is its own price (null = the
 * product's). A variant with its own price is taken down by the product's %.
 */
export function variantSellingPrice(
  enabled: boolean,
  productPrice: unknown,
  productDiscounted: unknown,
  override: unknown,
): SellingPrice {
  const base = productSellingPrice(enabled, productPrice, productDiscounted);
  const own = num(override);
  if (own == null) return base;
  if (base.list_price == null || base.list_price <= 0) return { price: own, list_price: null };
  const ratio = base.price / base.list_price;
  const now = round2(own * ratio);
  return now < own ? { price: now, list_price: own } : { price: own, list_price: null };
}

/** What a stored bill line needs to show its discount. */
export interface DiscountedLine {
  unit_price: unknown;
  quantity: unknown;
  list_price?: unknown;
  unit_factor?: unknown;
}

export interface LineDiscount {
  /** Original price of one of the unit the line was BILLED in. */
  originalUnitPrice: number;
  pct: number;
  /** How much less the customer paid on this line. */
  saved: number;
}

/**
 * The discount on a bill line, or null. Prices on the line are per BASE unit
 * (lib/sale-units), so the original is shown per billed unit the same way
 * `soldAs` shows the price.
 */
export function lineDiscount(line: DiscountedLine): LineDiscount | null {
  const list = num(line.list_price);
  const price = num(line.unit_price);
  const qty = num(line.quantity) ?? 0;
  if (list == null || price == null) return null;
  const pct = offPercent(list, price);
  if (pct == null) return null;
  const factor = num(line.unit_factor);
  const per = factor != null && factor > 0 ? factor : 1;
  return {
    originalUnitPrice: round2(list * per),
    pct,
    saved: round2(Math.max(0, (list - price) * qty)),
  };
}

/** Total saved across a bill's lines — for "You saved" on the slip. */
export function billSaving(lines: DiscountedLine[]): number {
  return round2(lines.reduce((a, l) => a + (lineDiscount(l)?.saved ?? 0), 0));
}

/**
 * The original price to store on a bill line (`sale_items.list_price`), or
 * null — only when the line really was sold below it. A price the cashier
 * typed back up to the normal price is no discount.
 */
export function storedListPrice(listPrice: unknown, unitPrice: unknown): number | null {
  const l = num(listPrice);
  return l != null && offPercent(l, unitPrice) != null ? round2(l) : null;
}
