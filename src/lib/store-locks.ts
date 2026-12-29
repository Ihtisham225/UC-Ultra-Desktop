/**
 * What the OWNER has put behind the authenticator for the whole store: single
 * reports, the profit on each bill, and the margin button at the till
 * (`shops.code_locks`).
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
  /** On a hospital's Reports page: as well as the shops', or only there. */
  hospital?: true | "only";
}

export const LOCKABLE_REPORTS: LockableReport[] = [
  { key: "report.summary", label: "Summary", craft: false },
  { key: "report.balance-sheet", label: "Balance sheet", craft: false },
  { key: "report.sales", label: "Sales", craft: false },
  { key: "report.purchases", label: "Purchases", craft: "both", hospital: true },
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
  { key: "report.expenses", label: "Expenses", craft: false, hospital: true },
  { key: "report.payroll", label: "Payroll", craft: "both", hospital: true },
  { key: "report.assets", label: "Assets", craft: "both", hospital: true },
  { key: "report.accounts", label: "Cash & bank", craft: "both", hospital: true },
  { key: "report.customers", label: "Customers", craft: false },
  { key: "report.areas", label: "Areas", craft: false },
  { key: "report.recovery", label: "Recovery", craft: false },
  { key: "report.ledger", label: "Ledger", craft: false },
  { key: "report.collection", label: "Collection", craft: false },
  { key: "report.payments", label: "Payments", craft: false, hospital: true },
  { key: "report.cheques", label: "Cheques", craft: "both", hospital: true },
  { key: "report.tax", label: "Tax", craft: false },
  // The statement and everything worked out from the same cases.
  { key: "report.cases", label: "Cases & statement", craft: false, hospital: "only" },
  { key: "report.patients", label: "Patients", craft: false, hospital: "only" },
  { key: "report.attendance", label: "Attendance", craft: false, hospital: "only" },
  { key: "report.leaves", label: "Leaves", craft: false, hospital: "only" },
  { key: "report.rosters", label: "Rosters", craft: false, hospital: "only" },
];

/** The margin button under "Paying now" at the till. */
export const POS_MARGIN_LOCK = "pos.margin";

/** Profit per bill: on the Sales page and in Reports → Sales. */
export const BILL_PROFIT_LOCK = "sales.profit";

/**
 * Bill profit had no switch of its own at first: the margin's lock covered it.
 * So a list with the margin and no word on bill profit means BOTH are locked —
 * reading it any other way would uncover profit an owner had hidden. This
 * marker is how a list says "the margin only". Not a lock itself.
 */
const BILL_PROFIT_OPEN = "sales.profit.open";

/**
 * Summary lists the entries of all of these together, so it can't stay open
 * while one of them is locked — the locked figures would simply be read there.
 */
export const SUMMARY_LOCK = "report.summary";
const IN_SUMMARY = [
  "report.sales", "report.purchases", "report.suppliers", "report.returns", "report.expenses", "report.payroll",
  "report.assets", "report.accounts", "report.ledger", "report.collection", "report.payments",
];
export const summaryMustLock = (locks: string[]): boolean => IN_SUMMARY.some((k) => locks.includes(k));

/** The balance sheet repeats these reports' totals, so the same rule holds for it. */
export const BALANCE_SHEET_LOCK = "report.balance-sheet";
const IN_BALANCE_SHEET = ["report.accounts", "report.inventory", "report.assets", "report.ledger", "report.cheques", "report.pnl"];
export const balanceSheetMustLock = (locks: string[]): boolean => IN_BALANCE_SHEET.some((k) => locks.includes(k));

const KNOWN = new Set([...LOCKABLE_REPORTS.map((r) => r.key), POS_MARGIN_LOCK, BILL_PROFIT_LOCK, BILL_PROFIT_OPEN]);

/** Anything stored or sent → only keys this version knows about. */
export function normalizeStoreLocks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const keys = new Set(raw.filter((k): k is string => typeof k === "string" && KNOWN.has(k)));
  if (keys.has(POS_MARGIN_LOCK) && !keys.has(BILL_PROFIT_OPEN)) keys.add(BILL_PROFIT_LOCK);
  if (keys.has(BILL_PROFIT_LOCK) || !keys.has(POS_MARGIN_LOCK)) keys.delete(BILL_PROFIT_OPEN);
  if (summaryMustLock([...keys])) keys.add(SUMMARY_LOCK);
  if (balanceSheetMustLock([...keys])) keys.add(BALANCE_SHEET_LOCK);
  return [...keys];
}

/** What the settings form's switches say, ready to save (see BILL_PROFIT_OPEN). */
export function locksFromSwitches(on: string[]): string[] {
  return normalizeStoreLocks(on.includes(BILL_PROFIT_LOCK) ? on : [...on, BILL_PROFIT_OPEN]);
}

/** Only the real locks, for wording. */
export const namedLocks = (locks: string[]): string[] => locks.filter((k) => k !== BILL_PROFIT_OPEN);

export const reportKey = (tab: string) => `report.${tab}`;

export const storeLockLabel = (key: string): string =>
  key === POS_MARGIN_LOCK ? "Margin at the till"
  : key === BILL_PROFIT_LOCK ? "Profit on each bill"
  : LOCKABLE_REPORTS.find((r) => r.key === key)?.label ?? key;

/** The reports this store's Reports page actually has. */
export function reportsFor(craft: boolean, cheques: boolean, hospital = false): LockableReport[] {
  return LOCKABLE_REPORTS.filter(
    (r) => (hospital ? !!r.hospital : r.hospital !== "only" && (r.craft === "both" || r.craft === craft)) && (r.key !== "report.cheques" || cheques),
  );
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
