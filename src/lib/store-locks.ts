/**
 * What the OWNER has put behind the authenticator for the whole store: single
 * reports, and the margin button at the till (`shops.code_locks`).
 *
 * Not the same thing as lib/privacy, which is each person's own choice and only
 * hides things from themselves. A store lock applies to EVERYONE who opens the
 * store, and only an owner's code opens it — if any staff code worked, anyone
 * could set up an authenticator of their own and walk past the lock.
 *
 * Pure — ⚠️ COPIED verbatim to the desktop app (`src/lib/store-locks.ts`).
 */

export interface LockableReport {
  /** "report." + the tab's value on the Reports page. */
  key: string;
  label: string;
  /** Which Reports page has it: handicraft stores have their own set. */
  craft: boolean | "both";
}

export const LOCKABLE_REPORTS: LockableReport[] = [
  { key: "report.sales", label: "Sales", craft: false },
  { key: "report.purchases", label: "Purchases", craft: "both" },
  { key: "report.jobwork", label: "Job work", craft: true },
  { key: "report.pending", label: "At the factories", craft: true },
  { key: "report.balances", label: "Party balances", craft: true },
  { key: "report.suppliers", label: "Suppliers", craft: false },
  { key: "report.returns", label: "Returns", craft: false },
  { key: "report.inventory", label: "Inventory", craft: false },
  { key: "report.products", label: "Products", craft: false },
  { key: "report.sold-left", label: "Sold & left", craft: false },
  { key: "report.flow", label: "Flow", craft: false },
  { key: "report.pnl", label: "Profit & Loss", craft: false },
  { key: "report.expenses", label: "Expenses", craft: false },
  { key: "report.payroll", label: "Payroll", craft: "both" },
  { key: "report.assets", label: "Assets", craft: "both" },
  { key: "report.accounts", label: "Cash & bank", craft: "both" },
  { key: "report.customers", label: "Customers", craft: false },
  { key: "report.areas", label: "Areas", craft: false },
  { key: "report.recovery", label: "Recovery", craft: false },
  { key: "report.ledger", label: "Ledger", craft: false },
  { key: "report.collection", label: "Collection", craft: false },
  { key: "report.payments", label: "Payments", craft: false },
  { key: "report.cheques", label: "Cheques", craft: "both" },
  { key: "report.tax", label: "Tax", craft: false },
];

/** The margin button under "Paying now" at the till. */
export const POS_MARGIN_LOCK = "pos.margin";

const KNOWN = new Set([...LOCKABLE_REPORTS.map((r) => r.key), POS_MARGIN_LOCK]);

/** Anything stored or sent → only keys this version knows about. */
export function normalizeStoreLocks(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((k): k is string => typeof k === "string" && KNOWN.has(k)))] : [];
}

export const reportKey = (tab: string) => `report.${tab}`;

export const storeLockLabel = (key: string): string =>
  key === POS_MARGIN_LOCK ? "Margin at the till" : LOCKABLE_REPORTS.find((r) => r.key === key)?.label ?? key;

/** The reports this store's Reports page actually has. */
export function reportsFor(craft: boolean, cheques: boolean): LockableReport[] {
  return LOCKABLE_REPORTS.filter((r) => (r.craft === "both" || r.craft === craft) && (r.key !== "report.cheques" || cheques));
}

/**
 * Does reading this data need the owner's code? Some figures feed more than one
 * report; they stay readable while ANY report using them is open to all,
 * otherwise locking one would blank the other.
 */
export function needsStoreCode(locks: string[], keys: string | string[]): boolean {
  const all = Array.isArray(keys) ? keys : [keys];
  return all.length > 0 && all.every((k) => locks.includes(k));
}
