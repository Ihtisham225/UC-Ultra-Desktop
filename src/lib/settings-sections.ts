/**
 * Which settings a store type is shown.
 *
 * A hospital was being handed the whole shop's Settings page — receipt
 * layouts, order numbers, salesmen, discounted prices, the cost price on the
 * till — none of which it has a till to use, while the two settings UHMS DID
 * give it (the footer notes on its papers, and how MR and CATH numbers are
 * written) had no editor here at all. A shop, equally, has no use for a cath
 * register.
 *
 * ⚠️ An ALLOWLIST per section, for the same reason the hospital nav is one
 * (lib/app-nav): a feature shipped later turns up in every store type's
 * Settings unless someone remembers to exclude it, and nobody remembers every
 * time. Say where a new switch belongs when you add it.
 *
 * ⚠️ Shown is not the same as SET. Hiding a switch leaves the stored value
 * exactly as it was — a shop that turns into a hospital keeps its discounted
 * prices, and turns back to find them still on. Nothing here writes anything.
 *
 * Pure: a copy of the web app's src/lib/settings-sections.ts — keep the two in
 * step, or the browser and the terminal would offer different settings. The SERVER still accepts any field from any store type, on
 * purpose — an older terminal saving Settings must not have its values
 * rejected because this app has since decided its store type shouldn't see
 * them.
 */

import { isHandicraft } from "./handicraft";
import { isHospital } from "./hospital";
import { hospitalHasTill } from "./hospital-services";

/** Just enough of the shop to decide. */
export interface SectionShop {
  store_type?: string | null;
  /** Which services a hospital runs — one with a till gets the till's settings too. */
  hospital_services?: unknown;
}

/** The top-level tabs down the side of Settings. */
export type SettingsTab =
  | "profile"
  | "shop"
  | "receipt"
  | "notifications"
  | "appearance"
  | "security"
  | "shortcuts"
  | "investors"
  | "processes"
  | "data"
  | "danger";

/** The sections inside the Shop tab. */
export type ShopSection =
  | "details"
  | "business"
  | "features"
  | "numbering"
  | "registers"
  | "fields"
  | "menu";

/** The sections inside the Receipt tab. */
export type ReceiptSection = "sale" | "return" | "other" | "notes" | "all" | "printer";

/** Every switch on the Features section, so each can be placed on purpose. */
export type FeatureKey =
  | "negative_stock"
  | "attendance"
  | "lots"
  | "cheques"
  | "daybook"
  | "salesmen"
  | "markup"
  | "discounts"
  | "product_look"
  | "capitals"
  | "pos_cost"
  /** Till closing, instalments, wholesale, repairs, transfers (lib/shop-features). */
  | "extras";

/**
 * A hospital's set. Everything not named here is a shop's and a hospital does
 * not see it.
 *
 * ⚠️ Attendance and lots are NOT hospital-only and are absent from the shop
 * exclusions below on purpose: a cafe with eight staff wants a roster as much
 * as a ward does, and a pharmacy tracks expiry dates for exactly the reason a
 * hospital does. They are listed here because a hospital needs them, not
 * because only a hospital may have them.
 */
const HOSPITAL: {
  tabs: SettingsTab[];
  shop: ShopSection[];
  receipt: ReceiptSection[];
  features: FeatureKey[];
} = {
  // No Receipt layouts to choose between a sale slip and a return slip, and no
  // Investors: a hospital raises a case sheet, not a bill, and does not stock
  // goods on someone else's money.
  tabs: ["profile", "shop", "receipt", "notifications", "appearance", "security", "shortcuts", "data", "danger"],
  // "registers" in place of "numbering": MR and CATH numbers rather than order
  // and return numbers. No custom party fields — UHMS had none.
  shop: ["details", "business", "features", "registers", "menu"],
  // UHMS's Print tab: the footer notes, plus the heading this app puts on
  // every print.
  receipt: ["notes", "all", "printer"],
  features: ["negative_stock", "attendance", "lots", "capitals"],
};

/**
 * What a hospital with a till needs on top (lib/hospital-services): its slips,
 * its order numbers and the cost on the till's cards. Everything else a shop
 * has — salesmen, discounted prices, order types — stays out until one asks.
 */
const HOSPITAL_TILL: { shop: ShopSection[]; receipt: ReceiptSection[]; features: FeatureKey[] } = {
  shop: ["numbering"],
  receipt: ["sale", "return", "other"],
  features: ["pos_cost"],
};

/** The registers belong to a hospital and to nobody else. */
const HOSPITAL_ONLY_SHOP_SECTIONS: ShopSection[] = ["registers"];
/** The footer notes are a hospital's own papers. */
const HOSPITAL_ONLY_RECEIPT_SECTIONS: ReceiptSection[] = ["notes"];

export function settingsTabFor(shop: SectionShop | null | undefined, tab: SettingsTab): boolean {
  if (isHospital(shop)) return HOSPITAL.tabs.includes(tab);
  // Processing work is the workshop's own, and was already gated that way.
  if (tab === "processes") return isHandicraft(shop);
  return true;
}

export function shopSectionFor(shop: SectionShop | null | undefined, section: ShopSection): boolean {
  if (isHospital(shop)) {
    return HOSPITAL.shop.includes(section) || (hospitalHasTill(shop) && HOSPITAL_TILL.shop.includes(section));
  }
  return !HOSPITAL_ONLY_SHOP_SECTIONS.includes(section);
}

export function receiptSectionFor(shop: SectionShop | null | undefined, section: ReceiptSection): boolean {
  if (isHospital(shop)) {
    return HOSPITAL.receipt.includes(section) || (hospitalHasTill(shop) && HOSPITAL_TILL.receipt.includes(section));
  }
  return !HOSPITAL_ONLY_RECEIPT_SECTIONS.includes(section);
}

export function featureFor(shop: SectionShop | null | undefined, key: FeatureKey): boolean {
  // A workshop has no till for any of them to belong to.
  if (key === "extras" && isHandicraft(shop)) return false;
  if (isHospital(shop)) {
    return HOSPITAL.features.includes(key) || (hospitalHasTill(shop) && HOSPITAL_TILL.features.includes(key));
  }
  return true;
}

/**
 * The first section still visible, for a tab whose remembered choice has gone.
 * Someone who was last on "Numbering" and whose store became a hospital must
 * land somewhere rather than on a blank panel.
 */
export function firstVisible<T>(all: readonly T[], shown: (v: T) => boolean, fallback: T): T {
  return all.find(shown) ?? fallback;
}
