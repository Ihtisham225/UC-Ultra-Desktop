/**
 * Optional parts of the app a store switches on in Settings → Shop → Features:
 * till closing, instalments, wholesale, repairs and branch transfers. All off
 * until asked for, so nobody's menu grows on an update.
 *
 * One json column (`shops.extra_features`), read ONLY through `featuresOf`.
 * Off hides the pages; what was recorded is kept.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop.
 */
export const SHOP_FEATURES = [
  {
    key: "till_closing",
    label: "Till closing",
    help: "Count the drawer when the day or shift ends. The app works out what should be in it and shows who was short or over.",
  },
  {
    key: "instalments",
    label: "Instalment (qist) sales",
    help: "Put a payment schedule on a credit bill, with guarantors and CNIC. Payments are ordinary ledger payments; the app lists who is late.",
  },
  {
    key: "wholesale",
    label: "Wholesale prices, quotations and credit limits",
    help: "Give customers a wholesale price or a price of their own, write quotations that become bills, and warn the till when someone goes past their credit limit.",
  },
  {
    key: "repairs",
    label: "Repairs and warranty",
    help: "Job cards for devices left for repair, billed with the parts used. Products can carry a warranty, looked up later by IMEI, bill number or phone.",
  },
  {
    key: "transfers",
    label: "Branch transfers",
    help: "Send stock to another store of the same owner. It leaves here at once and joins the other store when they receive it, at its cost. Switch it on in both stores.",
  },
] as const;

export type ShopFeature = (typeof SHOP_FEATURES)[number]["key"];
export type ShopFeatures = Record<ShopFeature, boolean>;

/** The stored json, read safely: anything not exactly true is off. */
export function featuresOf(raw: unknown): ShopFeatures {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(SHOP_FEATURES.map((f) => [f.key, r[f.key] === true])) as ShopFeatures;
}

/** Does this shop have it? Takes the client's shop (`extra_features`). */
export function hasFeature(shop: { extra_features?: unknown } | null | undefined, key: ShopFeature): boolean {
  return featuresOf(shop?.extra_features)[key];
}
