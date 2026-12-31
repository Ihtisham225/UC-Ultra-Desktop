/**
 * The Reports page's server-side reports — assets, payroll, returns, cash &
 * bank, cheques. Their figures live only on the server (or are cheaper to
 * total there), so the web calls the actions in reports/actions.ts directly
 * and the terminal calls the very same actions over RPC.
 *
 * Types only. ⚠️ COPIED verbatim to the desktop, like
 * components/reports/MoreReports.tsx which renders them.
 */
import type { ChequeStatementRow } from "./cheque-statement";
import type { BalanceSheetData } from "./balance-sheet";

export interface AssetReportRow {
  id: string;
  name: string;
  category: string | null;
  purchase_date: string;
  cost: number;
  salvage_value: number;
  useful_life_months: number;
  /** How its cost reaches profit (lib/assets); missing from an older server = "wear". */
  method?: "wear" | "keep" | "deduct";
  status: string;
  disposed_at: string | null;
  disposal_amount: number | null;
  /** Straight-line charge per month of its life (0 when kept as it is). */
  monthly: number;
  /** Taken off profit inside the period: depreciation, or the whole price. */
  depreciation: number;
  /** Charged from purchase up to the end of the period. */
  accumulated: number;
  /** Cost less accumulated, at the end of the period (0 once it has left). */
  book_value: number;
  /** Profit (+) or loss (−) on a sale / write-off inside the period. */
  gain: number | null;
  bought_in_period: boolean;
}

export interface PayrollReportPayment {
  id: string;
  date: string;
  employee: string;
  type: "advance" | "salary" | "bonus";
  amount: number;
  account: string | null;
  note: string | null;
}

export interface PayrollReportEmployee {
  key: string;
  name: string;
  is_active: boolean;
  salary_amount: number;
  salary_period: string | null;
  salary: number;
  advance: number;
  bonus: number;
  total: number;
  /** Payslips whose pay period overlaps the dates: their net pay. */
  payslips: number;
  payslips_net: number;
  /** Finalized payslips not yet paid out. */
  awaiting: number;
}

export interface PayrollReport {
  employees: PayrollReportEmployee[];
  payments: PayrollReportPayment[];
}

export interface ReturnReportRow {
  id: string;
  kind: "customer" | "supplier";
  number: string | null;
  date: string;
  party: string | null;
  /** The customer, and the till of a customer return (wholesale / retail, lib/customer-type). */
  party_id?: string | null;
  till?: string | null;
  /** The bill (customer) or purchase reference (supplier) it was against. */
  against: string | null;
  lines: number;
  quantity: number;
  deduction: number;
  amount: number;
  to_ledger: boolean;
  account: string | null;
  reason: string | null;
  /** The goods, tagged for the Category / Brand filter (older servers send none). */
  items?: ReturnReportItem[];
}

export interface ReturnReportItem {
  product_name: string;
  quantity: number;
  line_total: number;
  category_id: string | null;
  category: string | null;
  brand_id: string | null;
  brand: string | null;
}

export interface AccountReportRow {
  id: string;
  name: string;
  type: string;
  is_archived: boolean;
  opening: number;
  money_in: number;
  money_out: number;
  closing: number;
}

export interface AccountKindRow {
  kind: string;
  money_in: number;
  money_out: number;
}

export interface AccountsReport {
  accounts: AccountReportRow[];
  by_kind: AccountKindRow[];
}

/** One line of a money account's history, oldest first, with the balance after it. */
export interface AccountHistoryLine {
  id: string;
  /** yyyy-mm-dd */
  date: string;
  /** Signed: money in is positive, money out negative. */
  amount: number;
  running: number;
  kind: string;
  /** The other account, on a transfer. */
  transfer_name: string | null;
  /** Whose ledger it was paid on, for a ledger payment. */
  person: string | null;
  note: string | null;
  sale_id: string | null;
  purchase_id: string | null;
  debt_id: string | null;
}

export interface AccountHistory {
  /** The balance the account was opened with. */
  opening_balance: number;
  /** Everything that ever moved through it. */
  lines: AccountHistoryLine[];
}

export interface ChequeReportRow {
  id: string;
  number: string;
  bank: string | null;
  party: string;
  party_id?: string | null;
  direction: "received" | "issued";
  amount: number;
  /** Paid towards it in parts. Optional: an older server doesn't send it. */
  paid?: number;
  cheque_date: string;
  status: "pending" | "cleared" | "bounced";
  /** yyyy-mm-dd it cleared or bounced, if it has. */
  settled_on: string | null;
}

/** How a collection came in. */
export type CollectionVia = "cash" | "bank" | "wallet" | "cheque" | "none";

/**
 * One payment a customer made against their khata. A payment spread over
 * several bills is ONE row (lib/payment-parts). A cheque or cash for more than
 * was owed shows its excess as a separate "advance" row — that is how it is
 * stored (splitOverpayment), and it is money in all the same.
 */
export interface CollectionRow {
  id: string;
  /** yyyy-mm-dd. */
  date: string;
  /** Groups a person's rows: party id when there is one, else the name. */
  party_key: string;
  person_name: string;
  phone: string | null;
  receipt_number: string | null;
  via: CollectionVia;
  /** The account's name, or "Cheque 123456 · Bank". */
  via_label: string;
  amount: number;
  discount: number;
  bills: number;
  /** Part of `amount` that was more than they owed, now held as credit. */
  extra: number;
  /** The whole row is such credit (they owed nothing when they paid). */
  advance: boolean;
  /** For a cheque: pending / cleared / bounced. A bounced one collected nothing. */
  cheque_status: "pending" | "cleared" | "bounced" | null;
  notes: string | null;
}

/** What a payment was for, in the Payments report. */
export type PaymentKind =
  | "sale" | "ledger_in" | "supplier_refund" | "cheque_in"
  | "ledger_out" | "purchase" | "refund" | "expense" | "salary" | "cheque_out"
  // No money moved — what was left on the ledger (dir "ledger").
  | "sale_credit" | "purchase_credit" | "ledger_entry"
  // Goods came back and the value went on the ledger instead of being paid.
  | "return_credit" | "supplier_return_credit";

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  sale: "Sale",
  ledger_in: "Ledger received",
  supplier_refund: "Supplier refund",
  ledger_out: "Ledger paid",
  purchase: "Purchase paid",
  refund: "Customer refund",
  expense: "Expense",
  salary: "Salary",
  cheque_in: "Cheque received",
  cheque_out: "Cheque given",
  sale_credit: "Bill not paid",
  purchase_credit: "Purchase not paid",
  ledger_entry: "Ledger entry",
  return_credit: "Return, to their ledger",
  supplier_return_credit: "Supplier return, to their ledger",
};

/**
 * One payment in or out, in the Payments report — every way money changes
 * hands, on the same rules as the dashboard's Today's money (lib/today-money):
 * a sale by its tenders, ledger settlements (a payment spread over several
 * bills is one row), purchases by what was handed over, refunds, expenses and
 * wages. A return that went on the ledger instead of being paid out is a "ledger"
 * row; settlements made by goods moved no money and are not here.
 */
export interface PaymentRow {
  /** Unique within the report. */
  id: string;
  /** yyyy-mm-dd. */
  date: string;
  /** "ledger": nothing changed hands — it went on the ledger (an unpaid bill or purchase, a ledger entry). */
  dir: "in" | "out" | "ledger";
  kind: PaymentKind;
  /** For dir "ledger": which way it is owed. */
  owed?: "to_you" | "by_you" | null;
  /** Bill / purchase / receipt / return number, when there is one. */
  ref: string | null;
  /** Groups a person's rows: party id when there is one, else the name. */
  party_key: string | null;
  party_name: string | null;
  party_phone: string | null;
  /** "Customer", "Supplier", "Customer & supplier", "Staff"… */
  party_role: string | null;
  /** A bill's order type: which till it was made at (lib/customer-type). */
  till?: string | null;
  via: CollectionVia;
  account_id: string | null;
  /** The account's name, "Cheque 123456 · Bank", or "No account". */
  via_label: string;
  amount: number;
  cheque_status: "pending" | "cleared" | "bounced" | null;
  /** Category, ledger note, payment kind… */
  detail: string | null;
  /** What the entry is filed under when that isn't a person: an expense's category. */
  head?: string | null;
  /** What `ref` opens: the bill, the purchase, or the person's ledger. */
  sale_id: string | null;
  purchase_id: string | null;
  debt_id: string | null;
}

export interface MoneyAccountInfo {
  id: string;
  name: string;
  type: string;
}

export interface PaymentsReport {
  rows: PaymentRow[];
  accounts: MoneyAccountInfo[];
}

/** The Summary report's entries: every payment row, plus what Payments leaves out. */
export type SummaryKind =
  | PaymentKind
  // An asset: what was paid, what was left owing on it, what it sold for.
  | "asset_bought" | "asset_credit" | "asset_sold"
  // Straight into or out of an account: a deposit, a withdrawal, zakat.
  | "other_in" | "other_out"
  // Between the shop's own accounts, or a cheque reaching one. Not income or spending.
  | "moved";

export interface SummaryRow extends Omit<PaymentRow, "kind"> {
  kind: SummaryKind;
  asset_id?: string | null;
}

export interface SummaryReport {
  rows: SummaryRow[];
  accounts: AccountReportRow[];
}

/** A purchase in the Suppliers report, with everything bought on it. */
export interface SupplierPurchaseRow {
  id: string;
  date: string;
  ref: string | null;
  /** Party id, or the typed name for a walk-in seller. */
  party_key: string;
  party_name: string;
  party_phone: string | null;
  area: string | null;
  walk_in: boolean;
  subtotal: number;
  tax: number;
  expenses: number;
  total: number;
  paid: number;
  /** Left unpaid when the purchase was made. */
  due: number;
  items: {
    id: string;
    /** Variant or product id; the name when the product is gone. */
    product_key: string;
    product_name: string;
    unit: string | null;
    quantity: number;
    unit_cost: number;
    /** Goods + tax + this line's expenses. */
    total: number;
  }[];
}

export interface SupplierPurchasesReport {
  purchases: SupplierPurchaseRow[];
  /** Goods sent back in the period. */
  returns: { party_key: string; party_name: string; amount: number }[];
  /** What the shop owes each supplier today (minus = they owe the shop). */
  owed_now: Record<string, number>;
}

/** One customer in the Areas report. */
export interface AreaCustomerRow {
  id: string;
  /** Their ID in this shop (lib/party-number). Optional: an older server doesn't send it. */
  party_number?: number | null;
  name: string;
  phone: string | null;
  city: string | null;
  address: string | null;
  /** Bills in the period and what they came to. */
  bills: number;
  sales: number;
  paid: number;
  returned: number;
  /** What they owe today, whatever the period (minus = the shop owes them). */
  owed_now: number;
  /**
   * The earliest due date ("yyyy-mm-dd") among the bills they still owe on —
   * the recovery sheet's last date. Null when none was set. Optional because
   * an older server doesn't send it.
   */
  due_date?: string | null;
}

export interface PurchaseTaxRow {
  date: string;
  subtotal: number;
  tax: number;
  total: number;
}

export interface MoreReportsApi {
  suppliers?: (fromISO: string, toISO: string) => Promise<SupplierPurchasesReport>;
  areas?: (fromISO: string, toISO: string) => Promise<AreaCustomerRow[]>;
  payments?: (fromDate: string, toDate: string, fromISO: string, toISO: string) => Promise<PaymentsReport>;
  summary?: (fromDate: string, toDate: string, fromISO: string, toISO: string) => Promise<SummaryReport>;
  balanceSheet?: (fromDate: string, toDate: string, fromISO: string, toISO: string) => Promise<BalanceSheetData>;
  /** Switches to another report's tab. With `ask`, only says whether this store has it. */
  openReport?: (tab: string, ask?: boolean) => boolean;
  /** Opens what a payment came from over the report (host-owned dialogs). */
  openEntry?: (link: { sale_id: string | null; purchase_id: string | null; debt_id: string | null }) => void;
  assets: (fromDate: string, toDate: string) => Promise<AssetReportRow[]>;
  payroll: (fromDate: string, toDate: string) => Promise<PayrollReport>;
  returns: (fromISO: string, toISO: string) => Promise<ReturnReportRow[]>;
  accounts: (fromDate: string, toDate: string) => Promise<AccountsReport>;
  /** One account's whole history, for the account filter. */
  accountHistory: (accountId: string) => Promise<AccountHistory>;
  cheques: (fromDate: string, toDate: string) => Promise<ChequeReportRow[]>;
  /** Every cheque with the payments made on it, for the cheque statement. */
  chequeStatement?: () => Promise<ChequeStatementRow[]>;
  collection: (fromDate: string, toDate: string) => Promise<CollectionRow[]>;
  /** Every product (with its variants) the Flow report can be run for. */
  flowProducts: () => Promise<FlowProductOption[]>;
  /** One product's flow — who bought it, at what price; who it was bought from. */
  productFlow: (productId: string, variantId: string | null, fromISO: string, toISO: string) => Promise<ProductFlow>;
  /** The shop's categories and brands, for the Category / Brand filters. */
  catalog?: () => Promise<{ categories: { id: string; name: string; parent_id: string | null }[]; brands: { id: string; name: string }[] }>;
}

export interface FlowProductOption {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  unit: string | null;
  is_active: boolean;
  variants: { id: string; name: string; sku: string | null; barcode: string | null }[];
  category_id?: string | null;
  category?: string | null;
  brand_id?: string | null;
  brand?: string | null;
}

/** One bill line of the product. Quantity and price are in the product's own unit. */
export interface FlowSaleLine {
  id: string;
  sale_id: string;
  date: string;
  receipt_number: string | null;
  /** Party id, or null for a walk-in. */
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  variant_name: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
  /** "2 Bottle @ 1,000" when the counter billed it in another unit. */
  sold_as: string | null;
}

export interface FlowPurchaseLine {
  id: string;
  date: string;
  reference: string | null;
  supplier_name: string | null;
  variant_name: string | null;
  quantity: number;
  unit_cost: number;
  /** Goods + this line's share of expenses. */
  line_total: number;
}

export interface FlowReturnLine {
  id: string;
  kind: "customer" | "supplier";
  date: string;
  number: string | null;
  party_name: string | null;
  variant_name: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface ProductFlow {
  product: { id: string; name: string; unit: string | null; stock_now: number };
  sales: FlowSaleLine[];
  purchases: FlowPurchaseLine[];
  returns: FlowReturnLine[];
  /** Rows were capped at this many per kind (newest kept). */
  capped: boolean;
}

/** Money-account movement kinds, in the shop's words. */
export const ACCOUNT_KIND_LABELS: Record<string, string> = {
  deposit: "Deposits",
  withdrawal: "Withdrawals",
  transfer: "Transfers",
  adjustment: "Adjustments",
  sale: "Sales",
  purchase: "Purchases",
  expense: "Expenses",
  payroll: "Salaries",
  refund: "Refunds",
  debt: "Ledger payments",
  asset: "Assets",
  zakat: "Zakat",
};
