/**
 * What this store calls itself: a hospital's screens say "Hospital name" and
 * "Print hospital logo", a pharmacy's "Pharmacy name", and so on. Any wording
 * about the business itself takes its noun from here — never write "shop" or
 * "store" by hand on a screen or a print a hospital can see.
 *
 * ⚠️ Like the print heading (lib/print-header), the type is MODULE STATE, set
 * by ShopProvider while it renders, because print builders can't call hooks.
 * Server code has no provider: pass the store type.
 *
 * Pure apart from that state. ⚠️ COPIED verbatim to the desktop.
 */

/** Also what the translations take: t("settings.shop.shopName", businessWords()). */
export type BusinessWords = {
  /** "hospital" */
  one: string;
  /** "Hospital" */
  One: string;
  /** Arabic, with its article: "المستشفى" */
  ar: string;
  /** What the Settings tab about the business is called. */
  tab: string;
};

const words = (one: string, ar: string, tab = "Shop"): BusinessWords => ({
  one, One: one.charAt(0).toUpperCase() + one.slice(1), ar, tab,
});

const SHOP = words("shop", "المحل");
const BUSINESS = words("business", "النشاط");

/** A type that isn't here is a shop. */
const BY_TYPE: Record<string, BusinessWords> = {
  hospital: words("hospital", "المستشفى", "Hospital"),
  pharmacy: words("pharmacy", "الصيدلية"),
  supermarket: words("store", "المتجر"),
  // One type covers a cafe, a restaurant and a fast food place.
  cafe: BUSINESS,
  industry: BUSINESS,
  wholesale: BUSINESS,
};

let current: string | null = null;

export function setBusinessType(storeType: string | null | undefined) {
  current = storeType ?? null;
}

/** The open store's words, or those of the type given. */
export function businessWords(storeType: string | null | undefined = current): BusinessWords {
  return BY_TYPE[storeType ?? ""] ?? SHOP;
}
