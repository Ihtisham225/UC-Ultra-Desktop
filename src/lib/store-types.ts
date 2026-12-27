/**
 * The kinds of business a store can be, in the order they are offered: on the
 * new-store form and in Settings → Shop. Pure, COPIED to the desktop — keep the
 * two in step.
 */
export const STORE_TYPES = [
  "phone", "computer", "pharmacy", "supermarket", "industry", "wholesale", "accessories",
  "cloth", "handicraft", "oil", "cafe", "hospital", "other",
] as const;

export type StoreType = (typeof STORE_TYPES)[number];

export const STORE_TYPE_LABELS: Record<StoreType, string> = {
  phone: "Phone Shop",
  computer: "Computer Shop",
  pharmacy: "Pharmacy",
  supermarket: "Supermarket / Mart",
  industry: "Industry",
  wholesale: "Whole Sale",
  accessories: "Accessories",
  cloth: "Cloth / Fabrics (wholesale & retail)",
  handicraft: "Handicraft / Shawls",
  oil: "Oil Change / Lubricants",
  cafe: "Cafe, Restaurant and Fast Food",
  hospital: "Hospital / Clinic",
  other: "Other",
};
