/**
 * Names written in CAPITAL LETTERS.
 *
 * UHMS wrote every patient and guardian name in capitals, and the hospitals
 * that came from it read their registers that way — a ward clerk scanning a
 * page of names finds one faster when they all look the same. So a hospital
 * keeps doing it here, and any other store can switch it on if it suits them.
 *
 * ⚠️ `shops.capitalise_names` is THREE-valued on purpose. Null means "whatever
 * this kind of store does", which is how the hospitals imported from UHMS get
 * the behaviour without a backfill, and how a store type added later can decide
 * for itself. True and false are the owner overriding that. Never read the
 * column directly — ask `capitalNamesOn`, so the default lives in one place.
 *
 * COPIED VERBATIM to the desktop (src/lib/capital-names.ts). Keep them in step:
 * the server capitalises what it stores, so a terminal that disagreed would
 * show the counter one thing and save another.
 */

import { isHospital } from "./hospital";

export interface CapitalNamesShop {
  store_type?: string | null;
  capitalise_names?: boolean | null;
}

/** Does this store write people's names in capitals? */
export function capitalNamesOn(shop?: CapitalNamesShop | null): boolean {
  if (!shop) return false;
  return shop.capitalise_names ?? isHospital(shop);
}

/**
 * A name as it should be stored.
 *
 * ⚠️ `toUpperCase`, not `toLocaleUpperCase`: the locale-aware one turns a
 * Turkish "i" into "İ", and these registers are typed in English and Urdu by
 * people whose browser locale is not something we control. Urdu and Arabic have
 * no capitals at all, so for them this is a no-op, which is the right answer
 * rather than a special case.
 */
export function capitalName(value: string, on: boolean): string {
  return on ? value.toUpperCase() : value;
}

/** The same, for a field that may be empty or absent. */
export function capitalNameOrNull(value: string | null | undefined, on: boolean): string | null {
  const t = (value ?? "").trim();
  if (!t) return null;
  return capitalName(t, on);
}
