/**
 * What a customer pays: their own price for the product, else the wholesale
 * price when they are a wholesale customer, else the ordinary price.
 *
 * Settings → Features → Wholesale. All prices are per STOCK unit.
 * Pure. ⚠️ COPIED verbatim to the desktop.
 */
export type PriceLevel = "wholesale" | null;
export const priceLevelOf = (v: unknown): PriceLevel => (v === "wholesale" ? "wholesale" : null);

export interface SpecialPrice { product_id: string; variant_id: string | null; price: number }

/** Everything the till needs to know about the customer on the bill. */
export interface CustomerPricing {
  customer_id: string;
  level: PriceLevel;
  /** The most they may owe; null = no limit. */
  credit_limit: number | null;
  /** What they owe now, across their whole ledger (below zero = we owe them). */
  balance: number;
  prices: SpecialPrice[];
  /** What each product last cost them: key = variant id, else product id. */
  last: Record<string, { price: number; at: string }>;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const val = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Below the ordinary price and above nothing, or it isn't a wholesale price. */
export function validWholesale(price: unknown, wholesale: unknown): number | null {
  const p = val(price), w = val(wholesale);
  return p !== null && w !== null && w > 0 && w < p ? r2(w) : null;
}

/** A size with a price of its own gets the same % off as the product. */
export function variantWholesale(price: unknown, wholesale: unknown, own: unknown): number | null {
  const w = validWholesale(price, wholesale);
  const o = val(own);
  if (w === null || o === null) return w;
  return validWholesale(o, o * (w / Number(price)));
}

/**
 * The special price, or null for the ordinary one. `ordinary` is what the till
 * would charge anyone (a discount included): wholesale never costs more than that.
 */
export function specialPriceFor(
  c: Pick<CustomerPricing, "level" | "prices"> | null,
  item: { product_id: string; variant_id: string | null; ordinary: number; wholesale: number | null },
): { price: number; source: "customer" | "wholesale" } | null {
  if (!c) return null;
  const own = c.prices.find((p) => p.product_id === item.product_id && p.variant_id === item.variant_id)
    // A price for the product covers its sizes, unless a size has its own.
    ?? (item.variant_id ? c.prices.find((p) => p.product_id === item.product_id && p.variant_id === null) : undefined);
  if (own) return { price: own.price, source: "customer" };
  if (c.level === "wholesale" && item.wholesale !== null && item.wholesale < item.ordinary) return { price: item.wholesale, source: "wholesale" };
  return null;
}

/** How far past the limit this bill's unpaid part takes them; 0 = within it. */
export function overLimitBy(c: Pick<CustomerPricing, "credit_limit" | "balance"> | null, unpaid: number): number {
  if (!c || c.credit_limit === null || unpaid <= 0) return 0;
  return Math.max(0, r2(c.balance + unpaid - c.credit_limit));
}

/** The Customers page's "Prices & limit" form. */
export interface CustomerPriceSettings {
  level: PriceLevel;
  credit_limit: number | null;
  no_reminders: boolean;
  prices: (SpecialPrice & { name: string; unit: string | null; ordinary: number })[];
}
export interface PricedProduct { key: string; product_id: string; variant_id: string | null; name: string; unit: string | null; price: number; wholesale: number | null }
export interface CustomerPricesApi {
  load: (customerId: string) => Promise<{ settings: CustomerPriceSettings; products: PricedProduct[] }>;
  save: (customerId: string, input: { level: PriceLevel; credit_limit: number | null; no_reminders: boolean; prices: SpecialPrice[] }) =>
    Promise<{ ok: true } | { ok: false; error: string }>;
}
