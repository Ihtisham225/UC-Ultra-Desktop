/**
 * Hospital shops (`store_type = "hospital"`), folded in from UHMS.
 *
 * A hospital does not sell at a till. It registers a patient, performs a
 * procedure, uses consumables off a named purchase lot, charges for the
 * diagnostics it ran, and bills all of it on ONE document — the discharge.
 * So everything till-shaped is hidden for them: the POS, bills, returns and
 * the customer list (patients take its place).
 *
 * Everything else it keeps, and wants: products, purchases, suppliers,
 * inventory, expenses, the ledger, money accounts, reports, analytics, staff,
 * payroll and settings all mean the same thing in a hospital as in a shop.
 *
 * Ask through these helpers rather than comparing `store_type` by hand, so the
 * rule lives in one place — the same discipline as isHandicraft / isOil /
 * isCafe. Plan and decisions: docs/hospital-migration.md
 */

export function isHospital(
  shop?: { store_type?: string | null } | null,
): boolean {
  return shop?.store_type === "hospital";
}

/**
 * ⚠️ A hospital's database holds health records, which changes what may leave
 * it. This is a gate, not a preference: a hospital's catalogue must be
 * structurally incapable of reaching an online storefront, not merely hidden
 * from the button that would send it. Asked by the online-catalogue sender and
 * by createOnlineStoreAction.
 */
export function canSellOnline(
  shop?: { store_type?: string | null } | null,
): boolean {
  return !isHospital(shop);
}
