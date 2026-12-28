/**
 * Cloth shops sell to two kinds of customer: wholesale and retail. The type is
 * written on the customer and shown wherever people are listed.
 *
 * It lives in the same column as the wholesale price level
 * (`suppliers.price_level`): "wholesale", "retail", or null when nobody has
 * said yet. ⚠️ lib/price-levels reads anything but "wholesale" as the ordinary
 * price, so "retail" changes no price.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop (pinned by its src/test/customer-type.test.ts).
 */
import { tillOrderTypes, RETAIL_TILL, WHOLESALE_TILL } from "./order-types";

export type CustomerType = "wholesale" | "retail";
export type CustomerTypeFilter = "all" | CustomerType | "none";

type ShopLike = { store_type?: string | null; order_types?: unknown } | null | undefined;

export const customerTypeOf = (v: unknown): CustomerType | null => (v === "wholesale" || v === "retail" ? v : null);

/** Only a cloth shop with both tills on has two kinds of customer to tell apart. */
export const usesCustomerTypes = (shop: ShopLike): boolean =>
  shop?.store_type === "cloth" && tillOrderTypes(shop).filter((t) => t.key === WHOLESALE_TILL || t.key === RETAIL_TILL).length === 2;

/** The shop's own names for its tills, since that is what it calls the customers too. */
export function customerTypeLabels(shop: ShopLike): Record<CustomerType, string> {
  const tills = tillOrderTypes(shop);
  return {
    wholesale: tills.find((t) => t.key === WHOLESALE_TILL)?.label ?? "Wholesale",
    retail: tills.find((t) => t.key === RETAIL_TILL)?.label ?? "Retail",
  };
}

export const NO_TYPE_LABEL = "Not set";

/**
 * Which kind a bill counts as: its customer's, else (a walk-in, or a customer
 * nobody has marked) the till it was made at.
 */
export const billCustomerType = (customer: CustomerType | null | undefined, till: string | null | undefined): CustomerType | null =>
  customer ?? (till === WHOLESALE_TILL ? "wholesale" : till === RETAIL_TILL ? "retail" : null);

/** undefined = not a customer at all (a supplier, a typed name), so never "not set". */
export const matchesCustomerType = (filter: CustomerTypeFilter, type: CustomerType | null | undefined): boolean =>
  filter === "all" || (filter === "none" ? type === null : type === filter);

/** The party in a ledger key ("owed_to_me|party:<id>", lib/ledger-groups); null for a name nobody registered. */
export function partyInLedgerKey(key: string): string | null {
  const i = key.indexOf("party:");
  return i < 0 ? null : key.slice(i + 6);
}
