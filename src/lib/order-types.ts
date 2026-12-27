/**
 * How a sale was served, and how it was paid — the shop's own POS flow.
 *
 * Every store chooses which order types its till offers (Settings → Shop →
 * "Till order types") and what they are called: Dine-in, Take away, Delivery,
 * Pick-up later, any of its own, and — for an oil shop — the oil change. The
 * chosen key is stored on the bill (`sales.order_type`) and the label is read
 * from the shop at display time, so renaming a type renames it on every old
 * bill too.
 *
 * ⚠️ Pure and COPIED verbatim to the desktop (pinned by its
 * src/test/order-types.test.ts) — change both together.
 */

export interface OrderTypeSetting {
  /** Stored on the bill. Built-ins keep fixed keys; the shop's own get "c_…". */
  key: string;
  label: string;
  enabled: boolean;
  /** One the shop added itself (can be removed, not just switched off). */
  custom?: boolean;
}

/**
 * An oil shop's oil change. A button at the till like Take away; choosing it
 * opens the vehicle form beside the bill, and the bill is stored with this key.
 */
export const OIL_CHANGE_KEY = "oil_change";

/**
 * "Regular sale" — an ordinary counter sale with no order type. Only a switch
 * in Settings (on by default, every store): off makes the till ask for a type
 * on every bill. Never stored on a bill — a regular sale's `order_type` is null.
 */
export const REGULAR_KEY = "regular";

/**
 * A cloth shop's two tills (lib/cloth). Which till a bill was made at is its
 * order type, and these are the only types such a shop has.
 */
export const WHOLESALE_TILL = "wholesale";
export const RETAIL_TILL = "retail";

const BUILT_IN: { key: string; label: string; hint: string }[] = [
  { key: "dine_in", label: "Dine-in", hint: "Eaten at the shop, with an optional table" },
  { key: "takeaway", label: "Take away", hint: "Packed for the customer to take" },
  { key: "delivery", label: "Delivery", hint: "Sent to the customer" },
  { key: "pickup", label: "Pick-up later", hint: "Ordered now, collected later" },
  { key: WHOLESALE_TILL, label: "Wholesale", hint: "Sells by the taan and the metre, at a price per metre" },
  { key: RETAIL_TILL, label: "Retail", hint: "The normal till: sells suits, at a price per suit" },
];

export const ORDER_TYPE_HINTS: Record<string, string> = {
  ...Object.fromEntries(BUILT_IN.map((b) => [b.key, b.hint])),
  [REGULAR_KEY]: "An ordinary counter sale — off makes the till ask for a type on every bill",
  [OIL_CHANGE_KEY]: "Opens the vehicle form at the till; recorded in the oil-change register",
};

/** Dine-in is a cafe's — tables and a kitchen. A cloth shop has its two tills and nothing else. */
const offeredTo = (key: string, storeType: string | null | undefined) =>
  storeType === "cloth" || key === WHOLESALE_TILL || key === RETAIL_TILL
    ? storeType === "cloth" && (key === WHOLESALE_TILL || key === RETAIL_TILL)
    : key === "dine_in" ? storeType === "cafe" : key === OIL_CHANGE_KEY ? storeType === "oil" : true;

const MAX_CUSTOM = 10;
const KEY = /^[a-z0-9_]{1,40}$/;

interface ShopLike {
  store_type?: string | null;
  order_types?: unknown;
  cloth_settings?: unknown;
}

/**
 * What a shop had before this setting existed, so nothing changes on deploy:
 * a cafe offered Dine-in / Takeaway / Delivery at the till, and an oil shop
 * always showed the vehicle form. Every other store offered nothing.
 */
function defaultEnabled(key: string, storeType: string | null | undefined): boolean {
  if (key === REGULAR_KEY) return true;
  if (key === OIL_CHANGE_KEY) return storeType === "oil";
  if (storeType === "cloth") return true;
  if (storeType === "cafe") return key === "dine_in" || key === "takeaway" || key === "delivery";
  return false;
}

/**
 * The shop's full list, saved or not: Regular sale, then every built-in this
 * store is offered (Dine-in only for a cafe, the oil change only for an oil
 * shop — right after Take away) in a fixed order, then the shop's own. Labels are trimmed and
 * never blank — a blank one falls back to the built-in name.
 */
export function orderTypeSettings(
  shop: ShopLike | null | undefined,
  /** The Settings form keeps a just-added row while its label is still blank. */
  opts?: { keepBlank?: boolean },
): OrderTypeSetting[] {
  const storeType = shop?.store_type ?? null;
  const saved = Array.isArray(shop?.order_types) ? (shop!.order_types as unknown[]) : null;
  const byKey = new Map<string, { label?: unknown; enabled?: unknown; custom?: unknown }>();
  for (const raw of saved ?? []) {
    const r = (raw ?? {}) as { key?: unknown };
    if (typeof r.key === "string" && KEY.test(r.key) && !byKey.has(r.key)) byKey.set(r.key, r as never);
  }
  const label = (v: unknown, fallback: string) => {
    const s = typeof v === "string" ? v.trim().slice(0, 30) : "";
    return s || fallback;
  };

  const builtIns = [
    { key: REGULAR_KEY, label: "Regular sale" },
    ...BUILT_IN.flatMap((b) => (b.key === "takeaway" ? [b, { key: OIL_CHANGE_KEY, label: "Oil change" }] : [b])),
  ].filter((b) => offeredTo(b.key, storeType));
  const out: OrderTypeSetting[] = builtIns.map((b) => {
    const s = byKey.get(b.key);
    return {
      key: b.key,
      label: label(s?.label, b.label),
      enabled: s && typeof s.enabled === "boolean" ? s.enabled : defaultEnabled(b.key, storeType),
    };
  });
  if (storeType === "cloth") {
    // A shop with both tills off could sell nothing.
    if (!out.some((t) => t.enabled)) out.find((t) => t.key === RETAIL_TILL)!.enabled = true;
    return out;
  }
  let customs = 0;
  for (const [key, s] of byKey) {
    if (!key.startsWith("c_") || customs >= MAX_CUSTOM) continue;
    const name = label(s.label, "");
    if (!name && !opts?.keepBlank) continue;
    out.push({ key, label: name, enabled: s.enabled !== false, custom: true });
    customs += 1;
  }
  return out;
}

/** The types the till offers, in order (Regular sale is the toggle's own "none" choice, not one of these). */
export function tillOrderTypes(shop: ShopLike | null | undefined): OrderTypeSetting[] {
  return orderTypeSettings(shop).filter((t) => t.enabled && t.key !== REGULAR_KEY);
}

/** Whether the till offers "Regular sale" (no type) — on unless the shop switched it off. */
export function regularSaleEnabled(shop: ShopLike | null | undefined): boolean {
  return orderTypeSettings(shop).find((t) => t.key === REGULAR_KEY)?.enabled ?? false;
}

/** What the till calls a sale with no type. */
export function regularSaleLabel(shop: ShopLike | null | undefined): string {
  return orderTypeSettings(shop).find((t) => t.key === REGULAR_KEY)?.label ?? "Regular sale";
}

/**
 * The type a bill is rung up as: the chosen one while the shop still offers
 * it; otherwise none — or, when Regular sale is switched off, the first type.
 */
export function effectiveTillOrderType(shop: ShopLike | null | undefined, chosen: string | null | undefined): string | null {
  const types = tillOrderTypes(shop);
  if (chosen && types.some((t) => t.key === chosen)) return chosen;
  return regularSaleEnabled(shop) ? null : types[0]?.key ?? null;
}

/** Whether an oil shop's till offers the oil change (and so the vehicle form). */
export function oilChangeEnabled(shop: ShopLike | null | undefined): boolean {
  return orderTypeSettings(shop).some((t) => t.key === OIL_CHANGE_KEY && t.enabled);
}

export function oilChangeLabel(shop: ShopLike | null | undefined): string {
  return orderTypeSettings(shop).find((t) => t.key === OIL_CHANGE_KEY)?.label ?? "Oil change";
}

/**
 * The name a bill's order type shows under — the shop's CURRENT label, so a
 * rename reaches old bills. A switched-off or since-removed type still reads
 * as something sensible rather than vanishing from history.
 */
export function orderTypeLabel(shop: ShopLike | null | undefined, key: unknown): string {
  if (typeof key !== "string" || !key) return "";
  const found = orderTypeSettings(shop).find((t) => t.key === key);
  if (found && key !== REGULAR_KEY) return found.label;
  const builtIn = BUILT_IN.find((b) => b.key === key);
  if (builtIn) return builtIn.label;
  if (key === "takeaway") return "Take away";
  return key.startsWith("c_") ? "Other" : key.replace(/_/g, " ");
}

/**
 * Which button the till starts on: Dine-in for a cafe, the oil change for an
 * oil shop (so the vehicle form is open, as it always was), else none — or the
 * first type when Regular sale is switched off. A cloth shop picks its own.
 */
export function defaultTillOrderType(shop: ShopLike | null | undefined): string | null {
  const types = tillOrderTypes(shop);
  if (shop?.store_type === "cloth") {
    const start = (shop.cloth_settings as { start_till?: unknown } | null | undefined)?.start_till === "wholesale" ? WHOLESALE_TILL : RETAIL_TILL;
    return types.some((t) => t.key === start) ? start : types[0]?.key ?? null;
  }
  for (const k of ["dine_in", OIL_CHANGE_KEY]) if (types.some((t) => t.key === k)) return k;
  return effectiveTillOrderType(shop, null);
}

/** A key the till may store: a built-in or one of the "c_…" form. */
export const isOrderTypeKey = (v: unknown): v is string => typeof v === "string" && KEY.test(v);

/** A fresh key for a type the shop adds itself. */
export function newCustomKey(existing: OrderTypeSetting[]): string {
  for (let i = 1; ; i++) {
    const key = `c_${i}`;
    if (!existing.some((t) => t.key === key)) return key;
  }
}

/** What Settings saves: just the keys, labels and switches. */
export function serializeOrderTypes(list: OrderTypeSetting[]): { key: string; label: string; enabled: boolean }[] {
  return list
    .filter((t) => KEY.test(t.key) && (t.label.trim() || !t.custom))
    .map((t) => ({ key: t.key, label: t.label.trim().slice(0, 30), enabled: !!t.enabled }));
}

// ─── How it was paid ────────────────────────────────────────────────────────

export type PaymentStatus = "paid" | "ledger" | "part";

/**
 * Paid in full, put entirely on the customer's ledger, or a bit of both.
 * `paid` is what was handed over (a cash checkout stores the change too, so
 * anything at or above the total is paid).
 */
export function paymentStatus(total: number | string, paid: number | string): PaymentStatus {
  const t = Number(total) || 0;
  const p = Number(paid) || 0;
  if (t <= 0 || p >= t - 0.005) return "paid";
  if (p <= 0.005) return "ledger";
  return "part";
}

/** The sales-page filters, in the order shown. */
export type SaleFilter =
  | { kind: "all" }
  | { kind: "order_type"; key: string }
  | { kind: "oil_change" }
  | { kind: "payment"; status: PaymentStatus };

export const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  paid: "Paid",
  ledger: "On ledger",
  part: "Part ledger",
};

/** Encode a filter as one string (a Select value / URL param). */
export const filterValue = (f: SaleFilter): string =>
  f.kind === "all" ? "all"
    : f.kind === "order_type" ? `type:${f.key}`
    : f.kind === "oil_change" ? OIL_CHANGE_KEY
    : `pay:${f.status}`;

export function parseFilter(v: unknown): SaleFilter {
  const s = typeof v === "string" ? v : "";
  if (s === OIL_CHANGE_KEY) return { kind: "oil_change" };
  if (s.startsWith("type:") && isOrderTypeKey(s.slice(5))) return { kind: "order_type", key: s.slice(5) };
  if (s === "pay:paid" || s === "pay:ledger" || s === "pay:part") return { kind: "payment", status: s.slice(4) as PaymentStatus };
  return { kind: "all" };
}

/** The filters the sales page offers this shop, with their labels. */
export function saleFilterOptions(shop: ShopLike | null | undefined): { value: string; label: string }[] {
  const settings = orderTypeSettings(shop);
  const types = settings.filter((t) => t.enabled && t.key !== OIL_CHANGE_KEY && t.key !== REGULAR_KEY);
  return [
    { value: "all", label: "All sales" },
    // "Regular sale" only means something next to other types.
    ...(types.length > 0 || settings.some((t) => t.key === OIL_CHANGE_KEY && t.enabled)
      ? [{ value: `type:${REGULAR_KEY}`, label: regularSaleLabel(shop) }]
      : []),
    ...types.map((t) => ({ value: `type:${t.key}`, label: t.label })),
    ...(settings.some((t) => t.key === OIL_CHANGE_KEY && t.enabled) ? [{ value: OIL_CHANGE_KEY, label: oilChangeLabel(shop) }] : []),
    { value: "pay:ledger", label: PAYMENT_LABELS.ledger },
    { value: "pay:part", label: PAYMENT_LABELS.part },
    { value: "pay:paid", label: PAYMENT_LABELS.paid },
  ];
}

/**
 * Whether a bill counts as an oil change: it was rung up as one, or it
 * carries a vehicle record whatever its type. A Take away bill with the car
 * filled in registers the car and its oil change too — NIAZ OIL asked for
 * this on 2026-12-11, after finding those cars missing from Vehicles.
 */
export function isOilChangeBill(sale: { order_type?: string | null; has_oil_change?: boolean }): boolean {
  return sale.order_type === OIL_CHANGE_KEY || !!sale.has_oil_change;
}

/** Whether one bill matches a filter — the desktop filters its offline list with this. */
export function saleMatchesFilter(
  sale: { order_type?: string | null; total: number | string; amount_paid?: number | string | null; has_oil_change?: boolean },
  f: SaleFilter,
): boolean {
  switch (f.kind) {
    case "all": return true;
    case "order_type": return f.key === REGULAR_KEY ? !sale.order_type : sale.order_type === f.key;
    case "oil_change": return isOilChangeBill(sale);
    case "payment": return paymentStatus(sale.total, sale.amount_paid ?? 0) === f.status;
  }
}
